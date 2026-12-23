require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('../src/db');
const config = require('../src/config');
const { loadBaseData } = require('../src/db/bootstrap');
const { currentPeriod } = require('../src/lib/periods');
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
        company: 2,
        branches: 6,
        shifts: 2,
        shift_schedules: 14,
        departments: 7,
        vacation_accrual_rules: 11,
        reasons: 8,
        employees: 2,
        employee_shifts: 0,
        vacation_entitlements: 2,
      });
    }));

  it('abre el periodo de cada empleado en su último aniversario y no abre el de quien no cumple un año', () =>
    inEmptyDatabase(async (trx) => {
      const recent = path.join(directory, 'recent.json');
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      fs.writeFileSync(recent, JSON.stringify([EMPLOYEES[1], { ...EMPLOYEES[0], start_date: yesterday }]));

      const inserted = await loadBaseData(trx, { employeesFile: recent });

      const [period] = await trx('vacation_entitlements').select('years_of_service', 'period_start', 'period_end');
      const expected = currentPeriod('2018-06-01', new Date().toISOString().slice(0, 10));
      assert.equal(inserted.vacation_entitlements, 1);
      assert.deepEqual(
        [period.period_start, period.period_end, period.years_of_service],
        [expected.start, expected.end, expected.yearsOfService]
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

  it('asigna el turno del archivo, también a quien ya existe sin turno, sin pisar uno asignado', () =>
    inEmptyDatabase(async (trx) => {
      const withShifts = path.join(directory, 'with-shifts.json');
      fs.writeFileSync(withShifts, JSON.stringify([{ ...EMPLOYEES[0], shift: 'OFICINAS' }, { ...EMPLOYEES[1], shift: 'OPERACIONES' }]));
      await loadBaseData(trx, { employeesFile });
      await trx('employees').where({ employee_number: '0002' }).update({ shift_id: 1 });

      const inserted = await loadBaseData(trx, { employeesFile: withShifts });

      const shifts = await trx('employees').orderBy('employee_number').pluck('shift_id');
      assert.equal(inserted.employees, 0);
      assert.equal(inserted.employee_shifts, 1);
      assert.deepEqual(shifts, [1, 1]);
    }));

  it('carga empleados nuevos con su turno', () =>
    inEmptyDatabase(async (trx) => {
      const withShifts = path.join(directory, 'new-with-shifts.json');
      fs.writeFileSync(withShifts, JSON.stringify([{ ...EMPLOYEES[0], shift: 'OPERACIONES' }, EMPLOYEES[1]]));

      await loadBaseData(trx, { employeesFile: withShifts });

      assert.deepEqual(await trx('employees').orderBy('employee_number').pluck('shift_id'), [2, null]);
    }));

  it('trabaja sin archivo de empleados', () =>
    inEmptyDatabase(async (trx) => {
      const inserted = await loadBaseData(trx, { employeesFile: path.join(directory, 'missing.json') });

      assert.equal(inserted.employees, 0);
      assert.equal(inserted.vacation_entitlements, 0);
      assert.equal(inserted.company, 2);
    }));

  it('asigna a los empleados de THH el departamento y la sucursal de su código', () =>
    inEmptyDatabase(async (trx) => {
      const thh = path.join(directory, 'thh.json');
      fs.writeFileSync(
        thh,
        JSON.stringify([
          { employee_number: '5001', employee_name: 'Ana Oficina', branch: 'THH Hidalgo', department: 'THH_HGO_OFI', start_date: '2020-01-15', birth_date: '1990-03-02' },
          { employee_number: '5002', employee_name: 'Luis Operativo', branch: 'THH Puebla', department: 'THH_PUE_OPE', start_date: '2018-06-01', birth_date: '1985-11-20' },
          { employee_number: '5003', employee_name: 'Eva Aguascalientes', branch: 'THH Aguascalientes', department: 'THH_AGS_OPE', start_date: '2019-02-01', birth_date: '1991-04-05' },
        ])
      );

      await loadBaseData(trx, { employeesFile: thh });

      const rows = await trx('employees as e')
        .join('departments as d', 'd.department_id', 'e.department_id')
        .join('branches as b', 'b.branch_id', 'd.branch_id')
        .join('company as c', 'c.company_id', 'b.company_id')
        .orderBy('e.employee_number')
        .select('e.employee_number', 'd.department_name', 'b.code as branch_code', 'c.folio', 'e.company_id');
      const thhCompany = await trx('company').where('folio', 'THH').first('company_id');
      assert.deepEqual(
        rows.map(({ employee_number, department_name, branch_code, folio }) => [employee_number, department_name, branch_code, folio]),
        [
          ['5001', 'Oficina', 'THH_HGO', 'THH'],
          ['5002', 'Operativo', 'THH_PUE', 'THH'],
          ['5003', 'Operativo', 'THH_AGS', 'THH'],
        ]
      );
      assert.ok(rows.every((row) => row.company_id === thhCompany.company_id));
    }));

  it('rechaza un empleado con departamento desconocido y no deja nada a medias', async () => {
    const invalid = path.join(directory, 'invalid-department.json');
    fs.writeFileSync(invalid, JSON.stringify([{ ...EMPLOYEES[0], branch: 'THH Hidalgo', department: 'THH_HGO_XXX' }]));

    await inEmptyDatabase(async (trx) => {
      await assert.rejects(loadBaseData(trx, { employeesFile: invalid }), /unknown department: THH_HGO_XXX/);
    });
  });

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
