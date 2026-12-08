require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const mailer = require('../src/lib/mailer');

const PASSWORD = 'Vacaciones2026!';
const DEPARTMENT = 1;
const SAME_BRANCH_DEPARTMENT = 2;

let server;
let token;
let hrToken;

before(async () => {
  server = await createServer();
  await server.initialize();
  const res = await server.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: 'sysadmin@grupo-jo.com', password: PASSWORD },
  });
  token = res.result.accessToken;
  hrToken = (await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'r.jimenez@jo.com.mx', password: PASSWORD } })).result.accessToken;
});

after(async () => {
  await server.stop();
  await db.destroy();
});

const call = (method, url, payload, jwt = token) =>
  server.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${jwt}` } });

const newEmployee = (changes) => ({
  department_id: DEPARTMENT,
  shift_id: 2,
  employee_number: '7101',
  employee_name: 'Prueba Empresa Uno',
  start_date: '2026-01-15',
  ...changes,
});

describe('Número de empleado por empresa', () => {
  let otherCompanyDepartment;

  before(async () => {
    const [company] = await db('company').insert({ folio: 'OTR', company_name: 'Otra Empresa SA de CV', status: 'active' }).returning('company_id');
    const [branch] = await db('branches').insert({ company_id: company.company_id, code: 'OTR_SEDE', branch_name: 'Sede Otra Empresa' }).returning('branch_id');
    const [department] = await db('departments').insert({ branch_id: branch.branch_id, code: 'OTR', department_name: 'Departamento Otra Empresa' }).returning('department_id');
    otherCompanyDepartment = department.department_id;
  });

  it('se puede repetir entre empresas pero no dentro de una', async () => {
    const first = await call('POST', '/employees', newEmployee());
    const otherCompany = await call('POST', '/employees', newEmployee({ department_id: otherCompanyDepartment, employee_name: 'Prueba Empresa Dos' }));
    const again = await call(
      'POST',
      '/employees',
      newEmployee({ department_id: SAME_BRANCH_DEPARTMENT, employee_name: 'Prueba Empresa Tres' }),
    );

    assert.equal(first.statusCode, 201);
    assert.equal(otherCompany.statusCode, 201);
    assert.equal(again.statusCode, 409);
    assert.equal(again.result.error.code, 'EMPLOYEE_NUMBER_EXISTS');
  });

  it('al cambiar de empresa se vuelve a validar el número', async () => {
    const created = await call('POST', '/employees', newEmployee({ employee_number: '7102', employee_name: 'Prueba Cambio' }));
    const clash = await call('POST', '/employees', newEmployee({ employee_number: '7102', department_id: otherCompanyDepartment, employee_name: 'Prueba Cambio Dos' }));
    const move = await call('PATCH', `/employees/${created.result.employee_id}`, { department_id: otherCompanyDepartment });

    assert.equal(clash.statusCode, 201);
    assert.equal(move.statusCode, 409);
  });

  it('pasa a otra empresa y sede cuando el número está libre allá', async () => {
    const created = await call('POST', '/employees', newEmployee({ employee_number: '7105', employee_name: 'Prueba Traslado' }));
    const id = created.result.employee_id;
    const place = () =>
      db('employees as e')
        .join('departments as d', 'd.department_id', 'e.department_id')
        .join('branches as b', 'b.branch_id', 'd.branch_id')
        .where('e.employee_id', id)
        .first('b.company_id as company', 'b.branch_id as branch', 'e.company_id as stored_company');

    const before = await place();
    const move = await call('PATCH', `/employees/${id}`, { department_id: otherCompanyDepartment });
    const after = await place();

    assert.equal(move.statusCode, 200);
    assert.notEqual(after.company, before.company);
    assert.notEqual(after.branch, before.branch);
    assert.equal(after.stored_company, after.company);
  });
});

describe('Turno opcional', () => {
  it('un empleado puede darse de alta sin turno y asignarlo o quitarlo después', async () => {
    const created = await call('POST', '/employees', newEmployee({ employee_number: '7106', employee_name: 'Prueba Sin Turno', shift_id: undefined }));
    const id = created.result.employee_id;

    assert.equal(created.statusCode, 201);
    assert.equal(created.result.shift_id, null);

    const assigned = await call('PATCH', `/employees/${id}`, { shift_id: 1 });
    const cleared = await call('PATCH', `/employees/${id}`, { shift_id: null });

    assert.equal(assigned.result.shift_id, 1);
    assert.equal(cleared.statusCode, 200);
    assert.equal(cleared.result.shift_id, null);
  });

  it('sin turno se usa la semana de lunes a sábado y el sábado cuenta solo si se habilita', async () => {
    const created = await call('POST', '/employees', newEmployee({ employee_number: '7107', employee_name: 'Prueba Semana', shift_id: undefined, start_date: '2020-01-15' }));
    const id = created.result.employee_id;
    const reason = await db('reasons').where({ description: 'Vacaciones' }).first('reason_id');
    const monday = '2030-03-04';
    const sunday = '2030-03-10';

    const preview = await call('POST', '/notices/preview', {
      employee_id: id,
      reason_id: reason.reason_id,
      absence_start_date: monday,
      absence_end_date: sunday,
    });

    const withSaturday = await call('POST', '/notices/preview', {
      employee_id: id,
      reason_id: reason.reason_id,
      absence_start_date: monday,
      absence_end_date: sunday,
      include_saturday: true,
    });

    assert.equal(preview.result.breakdown.days, 5);
    assert.equal(preview.result.breakdown.rest_days, 2);
    assert.equal(withSaturday.result.breakdown.days, 6);
    assert.equal(withSaturday.result.breakdown.rest_days, 1);
  });
});

describe('Cuentas de empleado', () => {
  it('no se crean desde Usuarios sino desde el empleado', async () => {
    const roleId = (await db('roles').where({ role_code: 'EMPLOYEE' }).first('role_id')).role_id;
    const res = await call('POST', '/users', {
      username: 'empleado.directo',
      email: 'empleado.directo@jo.com.mx',
      role_id: roleId,
    });

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'EMPLOYEE_ACCOUNT_FROM_EMPLOYEE');
  });
});

describe('Eliminar y desactivar', () => {
  const names = (res) => res.result.data.map((row) => row.employee_name ?? row.department_name ?? row.username);

  it('un empleado eliminado por RH desaparece para RH pero el superusuario lo sigue viendo inactivo', async () => {
    const created = await call(
      'POST',
      '/employees',
      newEmployee({ employee_number: '7103', employee_name: 'Prueba Eliminar', email: 'prueba.eliminar@jo.com.mx' }),
    );
    const id = created.result.employee_id;
    const username = created.result.account.username;

    assert.equal((await call('DELETE', `/employees/${id}`, undefined, hrToken)).statusCode, 204);

    assert.deepEqual(names(await call('GET', '/employees?search=Prueba%20Eliminar', undefined, hrToken)), []);
    assert.equal((await call('GET', `/employees/${id}`, undefined, hrToken)).statusCode, 404);

    const seen = await call('GET', `/employees/${id}`);
    assert.equal(seen.statusCode, 200);
    assert.equal(seen.result.status, 'inactive');
    assert.deepEqual(names(await call('GET', '/employees?search=Prueba%20Eliminar&status=inactive')), ['Prueba Eliminar']);

    const users = await call('GET', '/users?status=inactive&pageSize=100');
    assert.ok(!users.result.data.some((user) => user.username === username));
    assert.equal((await db('users').where('username', username).first()).status, 'inactive');
  });

  it('el superusuario puede reactivar al empleado y su cuenta vuelve con él', async () => {
    const created = await call(
      'POST',
      '/employees',
      newEmployee({ employee_number: '7104', employee_name: 'Prueba Reactivar', email: 'prueba.reactivar@jo.com.mx' }),
    );
    const id = created.result.employee_id;
    const accountStatus = async () => (await db('users').where('employee_id', id).first()).status;

    await call('DELETE', `/employees/${id}`);
    assert.equal(await accountStatus(), 'inactive');

    const back = await call('PATCH', `/employees/${id}`, { status: 'active' });

    assert.equal(back.statusCode, 200);
    assert.equal(await accountStatus(), 'active');
    assert.deepEqual(names(await call('GET', '/employees?search=Prueba%20Reactivar', undefined, hrToken)), ['Prueba Reactivar']);
  });

  it('un departamento inactivo solo lo ve el superusuario', async () => {
    const created = await call('POST', '/departments', { branch_id: 1, code: 'ZZT', department_name: 'Prueba Oculto' });
    await call('DELETE', `/departments/${created.result.department_id}`);

    assert.ok(!names(await call('GET', '/departments?pageSize=100', undefined, hrToken)).includes('Prueba Oculto'));
    assert.ok(names(await call('GET', '/departments?status=inactive&pageSize=100')).includes('Prueba Oculto'));
  });

  it('un usuario desactivado queda visible para el superusuario y no puede entrar', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});
    const roleId = (await db('roles').where({ role_code: 'USER' }).first('role_id')).role_id;
    const created = await call('POST', '/users', {
      username: 'rh.eliminar',
      email: 'rh.eliminar@jo.com.mx',
      role_id: roleId,
    });
    const temporary = send.mock.calls[0].arguments[0].text.match(/Contraseña temporal: (\S+)/)[1];

    assert.equal((await call('DELETE', `/users/${created.result.user_id}`)).statusCode, 204);
    assert.ok(names(await call('GET', '/users?status=inactive&pageSize=100')).includes('rh.eliminar'));

    const login = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'rh.eliminar@jo.com.mx', password: temporary },
    });
    assert.equal(login.result.error.code, 'ACCOUNT_INACTIVE');
  });
});