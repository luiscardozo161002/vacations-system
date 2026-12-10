require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');

const PASSWORD = 'Vacaciones2026!';

let server;
let entitlement;
const tokens = {};

const login = async (email) => {
  const res = await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password: PASSWORD } });
  return res.result.accessToken;
};

const adjust = (role, payload) =>
  server.inject({
    method: 'PATCH',
    url: `/api/v1/vacation-entitlements/${entitlement.entitlement_id}`,
    headers: { authorization: `Bearer ${tokens[role]}` },
    payload,
  });

before(async () => {
  await db.seed.run();
  server = await createServer();
  await server.initialize();
  tokens.SUPERUSER = await login('sysadmin@grupo-jo.com');
  tokens.USER = await login('r.jimenez@jo.com.mx');
  entitlement = await db('vacation_entitlements as v')
    .join('employees as e', 'e.employee_id', 'v.employee_id')
    .where({ 'e.employee_number': '0001', 'v.status': 'active' })
    .first('v.entitlement_id', 'v.total_days');
});

after(async () => {
  await server.stop();
  await db.destroy();
});

describe('Ajuste de días usados', () => {
  it('RH no puede ajustar los días mientras el Superusuario no le dé el permiso', async () => {
    assert.equal((await adjust('USER', { used_days: 1 })).statusCode, 403);
  });

  it('el Superusuario ajusta los días y horas usados y queda en la auditoría', async () => {
    const res = await adjust('SUPERUSER', { used_days: 3, used_hours: 2 });
    const event = await db('auth_audit_log').where('event_type', 'BALANCE_ADJUSTED').orderBy('log_id', 'desc').first();

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.used_days, 3);
    assert.equal(Number(res.result.used_hours), 2);
    assert.ok(event);
  });

  it('RH puede ajustar cuando el Superusuario le da el permiso', async () => {
    const grant = await db('permissions').where('permission_code', 'balances:update').first('permission_id');
    const role = await db('roles').where('role_code', 'USER').first('role_id');
    await db('role_permissions').insert({ role_id: role.role_id, permission_id: grant.permission_id });
    tokens.USER = await login('r.jimenez@jo.com.mx');
    const res = await adjust('USER', { used_days: 1 });
    await db('role_permissions').where({ role_id: role.role_id, permission_id: grant.permission_id }).del();

    assert.equal(res.statusCode, 200);
  });

  it('no deja usar más días de los otorgados', async () => {
    const res = await adjust('SUPERUSER', { used_days: entitlement.total_days + 1, used_hours: 0 });

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.code ?? res.result.error?.code, 'INVALID_BALANCE');
  });
});
