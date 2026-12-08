require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('../src/db');
const config = require('../src/config');
const { loadBaseData } = require('../src/db/bootstrap');
const { createAdminAccount } = require('../src/db/accounts');

const ROLLBACK = Symbol('rollback');
const EMPLOYEES = [
  { employee_number: '0001', employee_name: 'Ana Campeche', branch: 'Campeche', start_date: '2020-01-15', birth_date: '1990-03-02' },
  { employee_number: '0002', employee_name: 'Luis Hidalgo', branch: 'Hidalgo', start_date: '2018-06-01', birth_date: '1985-11-20' },
];

let directory;
let employeesFile;

const emptyDatabase = (trx) => trx.raw('TRUNCATE company, shifts, reasons, vacation_accrual_rules, users RESTART IDENTITY CASCADE');

const inEmptyDatabase = async (work) => {
  try {
    await db.transaction(async (trx) => {
      await emptyDatabase(trx);
      await work(trx);
      throw ROLLBACK;
    });
  } catch (err) {
    if (err !== ROLLBACK) throw err;
  }
};

before(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bootstrap-'));
  employeesFile = path.join(directory, 'employees.json');
  fs.writeFileSync(employeesFile, JSON.stringify(EMPLOYEES));
});

after(async () => {
  fs.rmSync(directory, { recursive: true, force: true });
  await db.destroy();
});

describe('Bootstrap de datos base', () => {
  it('carga catálogos, organización, empleados y saldos', () =>
    inEmptyDatabase(async (trx) => {
      const inserted = await loadBaseData(trx, { employeesFile });

      assert.deepEqual(inserted, {
        company: 1,
        branches: 3,
        shifts: 2,
        shift_schedules: 14,
        departments: 2,
        vacation_accrual_rules: 11,
        reasons: 8,
        employees: 2,
        vacation_entitlements: 2,
      });
    }));

  it('usa la antigüedad y los días del archivo y calcula por ley a quien no los trae', () =>
    inEmptyDatabase(async (trx) => {
      const listed = path.join(directory, 'listed.json');
      fs.writeFileSync(listed, JSON.stringify([{ ...EMPLOYEES[0], seniority_years: 3, vacation_days: 16 }, EMPLOYEES[1]]));

      await loadBaseData(trx, { employeesFile: listed });

      const periods = await trx('vacation_entitlements as ve')
        .join('employees as e', 'e.employee_id', 've.employee_id')
        .join('vacation_accrual_rules as r', 'r.rule_id', 've.rule_id')
        .orderBy('e.employee_number')
        .select('e.employee_number', 've.years_of_service', 've.total_days', 'r.years_from');
      assert.deepEqual(
        periods.map(({ employee_number, years_of_service, total_days, years_from }) => [employee_number, years_of_service, total_days, years_from]),
        [
          ['0001', 3, 16, 3],
          ['0002', new Date().getFullYear() - 2018, 22, 6],
        ]
      );
    }));

  it('es idempotente y no pisa lo que RH ya editó', () =>
    inEmptyDatabase(async (trx) => {
      await loadBaseData(trx, { employeesFile });
      await trx('company').where('folio', 'JOR').update({ company_name: 'NOMBRE EDITADO' });

      const inserted = await loadBaseData(trx, { employeesFile });

      assert.ok(Object.values(inserted).every((count) => count === 0));
      assert.equal((await trx('company').where('folio', 'JOR').first()).company_name, 'NOMBRE EDITADO');
    }));

  it('trabaja sin archivo de empleados', () =>
    inEmptyDatabase(async (trx) => {
      const inserted = await loadBaseData(trx, { employeesFile: path.join(directory, 'missing.json') });

      assert.equal(inserted.employees, 0);
      assert.equal(inserted.vacation_entitlements, 0);
      assert.equal(inserted.company, 1);
    }));

  it('rechaza un empleado con sede desconocida y no deja nada a medias', async () => {
    const invalid = path.join(directory, 'invalid.json');
    fs.writeFileSync(invalid, JSON.stringify([{ ...EMPLOYEES[0], branch: 'Mérida' }]));

    await inEmptyDatabase(async (trx) => {
      await assert.rejects(loadBaseData(trx, { employeesFile: invalid }), /unknown branch: Mérida/);
    });
  });
});

describe('Alta de cuentas administrativas', () => {
  it('crea un superusuario con contraseña temporal', () =>
    inEmptyDatabase(async (trx) => {
      await loadBaseData(trx, { employeesFile });

      const { user, temporaryPassword } = await createAdminAccount(trx, { email: 'Admin@Empresa.com', role: config.roles.global });

      const row = await trx('users').where('user_id', user.user_id).first();
      assert.equal(row.email, 'admin@empresa.com');
      assert.equal(row.username, 'admin');
      assert.equal(row.must_change_password, true);
      assert.equal(row.employee_id, null);
      assert.ok(row.temporary_password_expires_at);
      assert.notEqual(row.password_hash, temporaryPassword);
      assert.deepEqual(await trx('user_branches').where('user_id', user.user_id).pluck('branch_id'), []);
    }));

  it('crea un usuario con sus sedes', () =>
    inEmptyDatabase(async (trx) => {
      await loadBaseData(trx, { employeesFile });

      const { user } = await createAdminAccount(trx, {
        email: 'rh@empresa.com',
        username: 'rh.campeche',
        role: config.roles.scoped,
        branches: ['JOR_CAMP', 'JOR_HGO'],
      });

      const branches = await trx('user_branches as ub')
        .join('branches as b', 'b.branch_id', 'ub.branch_id')
        .where('ub.user_id', user.user_id)
        .pluck('b.code');
      assert.deepEqual(branches.sort(), ['JOR_CAMP', 'JOR_HGO']);
      assert.equal(user.username, 'rh.campeche');
    }));

  it('rechaza datos incompletos, sedes inexistentes y cuentas repetidas', () =>
    inEmptyDatabase(async (trx) => {
      await loadBaseData(trx, { employeesFile });
      const scoped = config.roles.scoped;

      await assert.rejects(createAdminAccount(trx, { email: 'a@empresa.com', role: scoped }), /at least one branch/);
      await assert.rejects(createAdminAccount(trx, { email: 'a@empresa.com', role: scoped, branches: ['NOPE'] }), /Unknown branch codes: NOPE/);
      await assert.rejects(createAdminAccount(trx, { email: 'no-es-correo', role: scoped, branches: ['JOR_CAMP'] }), /email/);
      await assert.rejects(createAdminAccount(trx, { email: 'a@empresa.com', role: config.roles.employee }), /role/);

      await createAdminAccount(trx, { email: 'a@empresa.com', username: 'admin.uno', role: config.roles.global });
      await assert.rejects(createAdminAccount(trx, { email: 'A@empresa.com', role: config.roles.global }), /email a@empresa.com is already/);
      await assert.rejects(
        createAdminAccount(trx, { email: 'otro@empresa.com', username: 'Admin.Uno', role: config.roles.global }),
        /username admin.uno is already/
      );
    }));
});
