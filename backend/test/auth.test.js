require('./env');

const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const repository = require('../src/plugins/auth/repository');
const mailer = require('../src/lib/mailer');

const PASSWORD = 'Vacaciones2026!';

let server;

before(async () => {
  server = await createServer();
  await server.initialize();
});

after(async () => {
  await server.stop();
  await db.destroy();
});

const login = (payload) => server.inject({ method: 'POST', url: '/api/v1/auth/login', payload });
const postAuth = (path, payload) => server.inject({ method: 'POST', url: `/api/v1/auth/${path}`, payload });

const tokenFor = async (email) => {
  const res = await login({ email, password: PASSWORD });
  return res.result.accessToken;
};

describe('POST /auth/login', () => {
  it('inicia sesion con correo y contraseÃ±a', async () => {
    const res = await login({ email: 'r.jimenez@jo.com.mx', password: PASSWORD });

    assert.equal(res.statusCode, 200);
    assert.ok(res.result.accessToken);
    assert.ok(res.result.refreshToken);
  });

  it('inicia sesion con username', async () => {
    const res = await login({ username: 'j.perez', password: PASSWORD });

    assert.equal(res.statusCode, 200);
  });

  it('rechaza una contraseÃ±a incorrecta', async () => {
    const res = await login({ email: 'r.jimenez@jo.com.mx', password: 'incorrecta' });

    assert.equal(res.statusCode, 401);
    assert.equal(res.result.error.code, 'INVALID_CREDENTIALS');
  });

  it('responde igual a un correo que no existe', async () => {
    const res = await login({ email: 'nadie@ejemplo.com', password: PASSWORD });

    assert.equal(res.statusCode, 401);
    assert.equal(res.result.error.code, 'INVALID_CREDENTIALS');
  });

  it('bloquea la cuenta al quinto intento fallido seguido', async () => {
    const attempt = () => login({ email: 'j.navarro@jo.com.mx', password: 'incorrecta' });

    for (let i = 0; i < 4; i += 1) {
      assert.equal((await attempt()).statusCode, 401);
    }
    const fifth = await attempt();

    assert.equal(fifth.statusCode, 423);
    assert.equal(fifth.result.error.code, 'ACCOUNT_LOCKED');
  });
});

describe('rutas protegidas', () => {
  it('health no pide token', async () => {
    const res = await server.inject('/api/v1/health');

    assert.equal(res.statusCode, 200);
  });

  it('responde 401 sin token', async () => {
    const res = await server.inject('/api/v1/employees');

    assert.equal(res.statusCode, 401);
    assert.match(res.headers['www-authenticate'], /^Bearer\b/i);
  });

  it('responde 401 con un token invalido', async () => {
    const res = await server.inject({ url: '/api/v1/employees', headers: { authorization: 'Bearer no.es.valido' } });

    assert.equal(res.statusCode, 401);
  });

  it('responde 200 con un token valido', async () => {
    const token = await tokenFor('r.jimenez@jo.com.mx');
    const res = await server.inject({ url: '/api/v1/employees', headers: { authorization: `Bearer ${token}` } });

    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.result.data));
  });
});

describe('GET /auth/me', () => {
  it('devuelve el rol, el empleado vinculado y los permisos', async () => {
    const token = await tokenFor('r.jimenez@jo.com.mx');
    const res = await server.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } });

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.role.role_code, 'USER');
    assert.equal(res.result.employee.employee_id, 5);
    assert.ok(res.result.permissions.includes('approvals:review'));
  });
});

describe('POST /auth/refresh', () => {
  it('rota un token una sola vez si llegan dos peticiones simultÃ¡neas', async () => {
    const loggedIn = await login({ username: 'r.jimenez', password: PASSWORD });
    assert.equal(loggedIn.statusCode, 200);
    const { refreshToken } = loggedIn.result;

    const responses = await Promise.all([postAuth('refresh', { refreshToken }), postAuth('refresh', { refreshToken })]);
    assert.deepEqual(responses.map((res) => res.statusCode).sort(), [200, 401]);
    assert.equal(responses.find((res) => res.statusCode === 401).result.error.code, 'INVALID_REFRESH_TOKEN');
    const renewed = responses.find((res) => res.statusCode === 200).result;
    assert.notEqual(renewed.refreshToken, refreshToken);
    assert.equal((await postAuth('refresh', { refreshToken: renewed.refreshToken })).statusCode, 200);
  });

  it('conserva la sesiÃ³n anterior si falla la auditorÃ­a de la renovaciÃ³n', async (t) => {
    const loggedIn = await login({ username: 'r.jimenez', password: PASSWORD });
    assert.equal(loggedIn.statusCode, 200);
    const { refreshToken } = loggedIn.result;
    const audit = t.mock.method(repository, 'logAuditEvent', async () => {
      throw new Error('Fallo de auditorÃ­a');
    });

    const failed = await postAuth('refresh', { refreshToken });
    assert.equal(failed.statusCode, 500);
    assert.equal(failed.result.error.code, 'INTERNAL_ERROR');

    audit.mock.restore();
    assert.equal((await postAuth('refresh', { refreshToken })).statusCode, 200);
  });
});

describe('POST /auth/password-reset/request', () => {
  const email = 'reset-test@example.com';
  const GENERIC_MESSAGE = 'Si el correo está registrado, te enviamos una contraseña temporal';
  let userId;
  let originalHash;

  before(async () => {
    const { role_id, password_hash } = await db('users').where('username', 'j.perez').first('role_id', 'password_hash');
    originalHash = password_hash;
    const [user] = await db('users').insert({ username: 'reset-test', email, role_id, password_hash }).returning('user_id');
    userId = user.user_id;
  });

  beforeEach(async () => {
    await db('password_reset_tokens').where('user_id', userId).del();
    await db('users').where('user_id', userId).update({
      password_hash: originalHash,
      must_change_password: false,
      temporary_password_expires_at: null,
      status: 'active',
      failed_login_attempts: 0,
      locked_until: null,
    });
  });

  after(async () => {
    if (userId === undefined) return;
    await db('auth_audit_log').where('user_id', userId).del();
    await db('password_reset_tokens').where('user_id', userId).del();
    await db('user_sessions').where('user_id', userId).del();
    await db('users').where('user_id', userId).del();
  });

  const requestReset = (t, address = email) => {
    const send = t.mock.method(mailer, 'send', () => {});
    return postAuth('password-reset/request', { email: address }).then((res) => ({ res, send }));
  };

  const temporaryPasswordOf = (send) => send.mock.calls[0].arguments[0].text.split('\n')[4];

  it('envía una contraseña temporal por correo que sirve para iniciar sesión y exige cambiarla', async (t) => {
    const { res, send } = await requestReset(t);

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.message, GENERIC_MESSAGE);
    assert.equal(send.mock.callCount(), 1);
    assert.equal(send.mock.calls[0].arguments[0].to, email);
    const temporary = temporaryPasswordOf(send);
    assert.equal((await login({ email, password: PASSWORD })).statusCode, 401);
    const loggedIn = await login({ email, password: temporary });
    assert.equal(loggedIn.statusCode, 200);
    assert.equal(loggedIn.result.must_change_password, true);
  });

  it('revoca las sesiones abiertas y desbloquea la cuenta', async (t) => {
    const loggedIn = await login({ email, password: PASSWORD });
    assert.equal(loggedIn.statusCode, 200);
    await db('users').where('user_id', userId).update({ status: 'locked', failed_login_attempts: 5, locked_until: new Date(Date.now() + 3600000) });

    const { send } = await requestReset(t);

    assert.equal(send.mock.callCount(), 1);
    assert.equal((await postAuth('refresh', { refreshToken: loggedIn.result.refreshToken })).statusCode, 401);
    assert.equal((await login({ email, password: temporaryPasswordOf(send) })).statusCode, 200);
  });

  it('responde igual y no envía nada si el correo no existe', async (t) => {
    const { res, send } = await requestReset(t, 'nadie@ejemplo.com');

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.message, GENERIC_MESSAGE);
    assert.equal(send.mock.callCount(), 0);
  });

  it('no envía nada ni cambia la contraseña a una cuenta inactiva', async (t) => {
    await db('users').where('user_id', userId).update({ status: 'inactive' });

    const { res, send } = await requestReset(t);

    assert.equal(res.statusCode, 200);
    assert.equal(send.mock.callCount(), 0);
    const user = await db('users').where('user_id', userId).first('status');
    assert.equal(user.status, 'inactive');
  });

  it('ignora una segunda solicitud mientras dura el tiempo de espera', async (t) => {
    const first = await requestReset(t);
    const temporary = temporaryPasswordOf(first.send);
    first.send.mock.restore();

    const second = await requestReset(t);

    assert.equal(second.res.statusCode, 200);
    assert.equal(second.send.mock.callCount(), 0);
    assert.equal((await login({ email, password: temporary })).statusCode, 200);
  });

  it('conserva la contraseña actual si el correo no se puede enviar', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(mailer, 'send', async () => {
      throw new Error('Fallo de envío');
    });

    const res = await postAuth('password-reset/request', { email });

    assert.equal(res.statusCode, 200);
    assert.equal((await login({ email, password: PASSWORD })).statusCode, 200);
    assert.equal(await db('password_reset_tokens').where('user_id', userId).first('token_id'), undefined);
  });

  it('no genera contraseñas que nadie recibiría cuando no hay un envío real en producción', async (t) => {
    t.mock.getter(mailer, 'canDeliver', () => false);

    const { res, send } = await requestReset(t);

    assert.equal(res.statusCode, 200);
    assert.equal(send.mock.callCount(), 0);
    assert.equal((await login({ email, password: PASSWORD })).statusCode, 200);
  });
});
