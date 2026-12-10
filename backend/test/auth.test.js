require('./env');

const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const repository = require('../src/plugins/auth/repository');
const mailer = require('../src/lib/mailer');
const config = require('../src/config');
const { emails, Emails, EmailLayout } = require('../src/lib/emails');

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
    assert.match(fifth.result.error.message, /Espera \d+ minutos o restablece tu contraseña/);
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

describe('password recovery by link', () => {
  const email = 'reset-test@example.com';
  const GENERIC_MESSAGE = 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña';
  const NEW_PASSWORD = 'NuevaClave2026!';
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

  const requestReset = async (t, address = email) => {
    const send = t.mock.method(mailer, 'send', () => {});
    const res = await postAuth('password-reset/request', { email: address });
    send.mock.restore();
    return { res, mails: send.mock.calls.map((call) => call.arguments[0]) };
  };

  const requestToken = async (t) => {
    const { res, mails } = await requestReset(t);
    assert.equal(res.statusCode, 200);
    return /token=(\w+)/.exec(mails[0].text)[1];
  };

  const confirm = (token, newPassword = NEW_PASSWORD) => postAuth('password-reset/confirm', { token, newPassword });

  describe('POST /auth/password-reset/request', () => {
    it('envía un enlace al frontend por correo sin cambiar la contraseña', async (t) => {
      const { res, mails } = await requestReset(t);

      assert.equal(res.statusCode, 200);
      assert.equal(res.result.message, GENERIC_MESSAGE);
      assert.equal(mails.length, 1);
      assert.equal(mails[0].to, email);
      assert.match(mails[0].text, new RegExp(`${config.mail.frontendUrl}/restablecer-contrasena\\?token=\\w{64}`));
      assert.equal((await login({ email, password: PASSWORD })).statusCode, 200);
    });

    it('lleva el nombre y el logo de la empresa del usuario', async (t) => {
      const { mails } = await requestReset(t, 'r.jimenez@jo.com.mx');
      const company = await db('company').where('folio', 'JOR').first('company_id', 'company_name');

      assert.ok(mails[0].html.includes(company.company_name));
      assert.ok(mails[0].html.includes(`src="${config.app.publicUrl}/api/v1/companies/${company.company_id}/logo?v=`));
    });

    it('manda el correo genérico, sin empresa ni logo, al superusuario', async (t) => {
      const { mails } = await requestReset(t, 'sysadmin@grupo-jo.com');

      assert.equal(mails.length, 1);
      assert.ok(!mails[0].html.includes('<img'));
      assert.ok(!mails[0].html.includes('JUÁREZ'));
    });

    it('responde igual y no envía nada si el correo no existe', async (t) => {
      const { res, mails } = await requestReset(t, 'nadie@ejemplo.com');

      assert.equal(res.statusCode, 200);
      assert.equal(res.result.message, GENERIC_MESSAGE);
      assert.equal(mails.length, 0);
    });

    it('no envía nada a una cuenta inactiva', async (t) => {
      await db('users').where('user_id', userId).update({ status: 'inactive' });

      const { res, mails } = await requestReset(t);

      assert.equal(res.statusCode, 200);
      assert.equal(mails.length, 0);
    });

    it('no deja un enlace válido si el correo no se puede enviar', async (t) => {
      t.mock.method(console, 'error', () => {});
      t.mock.method(mailer, 'send', async () => {
        throw new Error('Fallo de envío');
      });

      const res = await postAuth('password-reset/request', { email });

      assert.equal(res.statusCode, 200);
      assert.equal(await db('password_reset_tokens').where('user_id', userId).first('token_id'), undefined);
    });

    it('no genera enlaces que nadie recibiría cuando no hay un envío real en producción', async (t) => {
      t.mock.getter(mailer, 'canDeliver', () => false);

      const { res, mails } = await requestReset(t);

      assert.equal(res.statusCode, 200);
      assert.equal(mails.length, 0);
      assert.equal(await db('password_reset_tokens').where('user_id', userId).first('token_id'), undefined);
    });
  });

  describe('POST /auth/password-reset/confirm', () => {
    it('consume el enlace una sola vez y revoca las sesiones y los enlaces pendientes', async (t) => {
      const loggedIn = await login({ email, password: PASSWORD });
      assert.equal(loggedIn.statusCode, 200);
      const otherToken = await requestToken(t);
      const token = await requestToken(t);

      const responses = await Promise.all([confirm(token), confirm(token)]);
      assert.deepEqual(responses.map((res) => res.statusCode).sort(), [200, 401]);
      assert.equal(responses.find((res) => res.statusCode === 401).result.error.code, 'INVALID_RESET_TOKEN');
      assert.equal((await confirm(otherToken)).statusCode, 401);
      assert.equal((await postAuth('refresh', { refreshToken: loggedIn.result.refreshToken })).statusCode, 401);
      assert.equal((await login({ email, password: NEW_PASSWORD })).statusCode, 200);
      assert.equal((await login({ email, password: PASSWORD })).statusCode, 401);
    });

    it('invalida el enlace anterior cuando se pide uno nuevo', async (t) => {
      const first = await requestToken(t);
      const second = await requestToken(t);

      assert.equal((await confirm(first)).statusCode, 401);
      assert.equal((await confirm(second)).statusCode, 200);
    });

    it('rechaza un enlace vencido', async (t) => {
      const token = await requestToken(t);
      await db('password_reset_tokens').where('user_id', userId).update({ expires_at: new Date(Date.now() - 1000) });

      const res = await confirm(token);

      assert.equal(res.statusCode, 401);
      assert.equal(res.result.error.code, 'INVALID_RESET_TOKEN');
    });

    it('desbloquea una cuenta bloqueada', async (t) => {
      const token = await requestToken(t);
      await db('users').where('user_id', userId).update({ status: 'locked', failed_login_attempts: 5, locked_until: new Date(Date.now() + 3600000) });

      assert.equal((await confirm(token)).statusCode, 200);
      assert.equal((await login({ email, password: NEW_PASSWORD })).statusCode, 200);
    });

    it('rechaza un enlace previo a la baja y conserva el estado de la cuenta', async (t) => {
      const token = await requestToken(t);
      await db('users').where('user_id', userId).update({ status: 'inactive' });

      const res = await confirm(token, 'OtraClave2026!');

      assert.equal(res.statusCode, 401);
      assert.equal(res.result.error.code, 'INVALID_RESET_TOKEN');
      const user = await db('users').where('user_id', userId).first('status');
      assert.equal(user.status, 'inactive');
    });

    it('rechaza una contraseña que no cumple la política', async (t) => {
      const token = await requestToken(t);

      assert.equal((await confirm(token, 'corta')).statusCode, 400);
      assert.equal((await confirm(token)).statusCode, 200);
    });
  });
});

describe('correo de recuperación', () => {
  const data = {
    user: { email: 'ana@ejemplo.com', username: 'ana' },
    link: 'https://app.ejemplo.com/restablecer-contrasena?token=abc',
    hours: 1,
  };

  it('escapa el nombre de la empresa y usa el logo de la empresa', () => {
    const { html } = emails.reset({ ...data, company: { name: 'Fletes & <Cía>', logo: 'https://cdn.ejemplo.com/logo.png' } });

    assert.ok(html.includes('Fletes &amp; &lt;Cía&gt;'));
    assert.ok(!html.includes('<Cía>'));
    assert.ok(html.includes('src="https://cdn.ejemplo.com/logo.png"'));
    assert.ok(html.includes('1 hora'));
  });

  it('sin empresa muestra el ícono del sistema y el aviso de varias horas', () => {
    const { html, text } = emails.reset({ ...data, company: null, hours: 2 });

    assert.ok(!html.includes('<img'));
    assert.ok(html.includes('Sistema de Vacaciones'));
    assert.ok(html.includes('2 horas'));
    assert.ok(text.includes(data.link));
  });

  it('usa el nombre, los colores y las iniciales configurados', () => {
    const branded = new Emails(new EmailLayout({ name: 'Portal RH', color: '#112233', accent: '#445566', badge: 'RH' }));

    const { html, subject, text } = branded.reset({ ...data, company: null });

    assert.ok(html.includes('background:#112233'));
    assert.ok(html.includes('background:#445566'));
    assert.ok(html.includes('>RH</div>'));
    assert.ok(html.includes('Portal RH'));
    assert.equal(subject, 'Restablece tu contraseña del Portal RH');
    assert.ok(text.includes('contraseña del Portal RH'));
  });
});
