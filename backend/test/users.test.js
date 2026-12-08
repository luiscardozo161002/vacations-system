require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const mailer = require('../src/lib/mailer');

let server;
let token;

before(async () => {
  server = await createServer();
  await server.initialize();
  const res = await server.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: 'sysadmin@grupo-jo.com', password: 'Vacaciones2026!' },
  });
  token = res.result.accessToken;
});

after(async () => {
  await server.stop();
  await db.destroy();
});

const call = (method, url, payload) =>
  server.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${token}` } });

describe('Usuarios', () => {
  it('el listado trae rol, empleado vinculado y sedes', async () => {
    const res = await call('GET', '/users');
    const hr = res.result.data.find((user) => user.username === 'r.jimenez');

    assert.equal(hr.role_code, 'USER');
    assert.equal(hr.employee_name, 'Roberto Jimenez Cruz');
    assert.deepEqual(hr.branch_codes, ['JOR_CAMP']);
    assert.equal(hr.password_hash, undefined);
  });

  const createUser = (payload = {}) =>
    call('POST', '/users', {
      username: 'rh.pruebas',
      email: 'rh.pruebas@jo.com.mx',
      ...payload,
    });

  it('el listado solo trae cuentas administrativas, no las de empleado', async () => {
    const res = await call('GET', '/users?pageSize=100');

    assert.ok(res.result.data.length > 0);
    assert.ok(res.result.data.every((user) => user.role_code !== 'EMPLOYEE'));
    assert.ok(!res.result.data.some((user) => user.username === 'j.perez'));
  });

  it('el alta devuelve el usuario listo para la tabla', async (t) => {
    t.mock.method(mailer, 'send', () => {});
    const role = await db('roles').where({ role_code: 'USER' }).first('role_id');

    const res = await createUser({ role_id: role.role_id });

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.role_code, 'USER');
    assert.deepEqual(res.result.branch_codes, []);
    assert.deepEqual(res.result.review_actions, ['approve', 'reject', 'cancel']);
  });

  it('el alta manda por correo una contraseña temporal que obliga a cambiarla y nunca la devuelve', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});
    const role = await db('roles').where({ role_code: 'USER' }).first('role_id');

    const res = await createUser({ username: 'rh.temporal', email: 'rh.temporal@jo.com.mx', role_id: role.role_id });

    const [mail] = send.mock.calls.map((call) => call.arguments[0]);
    const temporary = mail.text.match(/Contraseña temporal: (\S+)/)[1];
    assert.equal(res.result.email_sent, true);
    assert.equal(mail.to, 'rh.temporal@jo.com.mx');
    assert.ok(!JSON.stringify(res.result).includes(temporary));
    assert.equal(res.result.must_change_password, true);
    assert.ok(res.result.temporary_password_expires_at);
    const login = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'rh.temporal@jo.com.mx', password: temporary },
    });
    assert.equal(login.statusCode, 200);
    assert.equal(login.result.must_change_password, true);
  });

  it('avisa que no se envió el correo si falla, sin perder el alta', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(mailer, 'send', async () => {
      throw new Error('Fallo de envío');
    });
    const role = await db('roles').where({ role_code: 'USER' }).first('role_id');

    const res = await createUser({ username: 'rh.sincorreo', email: 'rh.sincorreo@jo.com.mx', role_id: role.role_id });

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.email_sent, false);
  });

  it('nadie puede fijar la contraseña de otro usuario al editarlo', async () => {
    const hr = (await call('GET', '/users')).result.data.find((user) => user.username === 'r.jimenez');

    const res = await call('PATCH', `/users/${hr.user_id}`, { password: 'Temporal2026!' });

    assert.equal(res.statusCode, 400);
  });

  it('el alta ya no acepta contraseña', async () => {
    const role = await db('roles').where({ role_code: 'USER' }).first('role_id');

    const res = await createUser({ username: 'rh.clave', email: 'rh.clave@jo.com.mx', role_id: role.role_id, password: 'Temporal2026!' });

    assert.equal(res.statusCode, 400);
  });
});
