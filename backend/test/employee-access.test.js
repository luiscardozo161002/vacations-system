require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const mailer = require('../src/lib/mailer');
const accessNotifier = require('../src/plugins/employees/access-notifier');

const PASSWORD = 'Vacaciones2026!';

let server;
let rh;

const call = (method, url, payload, token = rh) =>
  server.inject({ method, url, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });

const login = (email, password) => call('POST', '/api/v1/auth/login', { email, password }, null);

const capture = (t) => t.mock.method(mailer, 'send', () => {});
const mailsOf = (send) => send.mock.calls.map((call) => call.arguments[0]);
const passwordIn = (mail) => mail.text.match(/Contraseña temporal: (\S+)/)[1];
const lastPassword = (send) => passwordIn(mailsOf(send).at(-1));

const newEmployee = (number, extra = {}) =>
  call('POST', '/api/v1/employees', {
    department_id: 1,
    shift_id: 2,
    employee_number: number,
    employee_name: 'Empleado Prueba',
    start_date: '2026-11-01',
    ...extra,
  });

before(async () => {
  await db.seed.run();
  server = await createServer();
  await server.initialize();
  rh = (await login('r.jimenez@jo.com.mx', PASSWORD)).result.accessToken;
});

after(async () => {
  await db.seed.run();
  await server.stop();
  await db.destroy();
});

describe('Alta de empleado con correo', () => {
  it('crea su cuenta de Empleado con contraseña temporal de un mes', async (t) => {
    const send = capture(t);

    const res = await newEmployee('9001', { email: 'm.lopez@jo.com.mx' });

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.account.username, 'm.lopez');
    assert.equal(res.result.account.role_code, 'EMPLOYEE');
    assert.equal(res.result.account.must_change_password, true);
    assert.equal(lastPassword(send).length, 10);

    const days = (new Date(res.result.account.temporary_password_expires_at) - Date.now()) / 86400000;
    assert.ok(days > 27 && days < 32);
  });

  it('nunca devuelve la contraseña temporal a quien da de alta al empleado', async (t) => {
    const send = capture(t);

    const res = await newEmployee('9006', { email: 'n.oculta@jo.com.mx' });

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.temporary_password, undefined);
    assert.ok(!JSON.stringify(res.result).includes(lastPassword(send)));
  });

  it('obliga a cambiar la temporal y la limpia al cambiarla', async (t) => {
    const send = capture(t);
    await newEmployee('9002', { email: 'p.ruiz@jo.com.mx' });
    const temporary = lastPassword(send);
    const first = await login('p.ruiz@jo.com.mx', temporary);
    assert.equal(first.statusCode, 200);
    assert.equal(first.result.must_change_password, true);

    const changed = await call(
      'POST',
      '/api/v1/auth/me/password',
      { currentPassword: temporary, newPassword: 'MiClaveNueva2026!' },
      first.result.accessToken
    );
    assert.equal(changed.statusCode, 200);

    const me = await call('GET', '/api/v1/auth/me', undefined, changed.result.accessToken);
    assert.equal(me.result.must_change_password, false);
    assert.equal(me.result.temporary_password_expires_at, null);
  });

  it('usa otro nombre de usuario si el del correo ya existe', async () => {
    const res = await newEmployee('9003', { email: 'j.perez@gmail.com' });
    assert.equal(res.result.account.username, 'j.perez2');
  });

  it('no crea el empleado si el correo ya está en uso', async () => {
    const res = await newEmployee('9004', { email: 'j.navarro@jo.com.mx' });
    assert.equal(res.statusCode, 409);
    assert.equal(res.result.error.code, 'EMAIL_EXISTS');
    assert.equal(await db('employees').where('employee_number', '9004').first(), undefined);
  });

  it('sin correo da de alta al empleado sin cuenta', async () => {
    const res = await newEmployee('9005');
    assert.equal(res.statusCode, 201);
    assert.equal(res.result.account, null);
    assert.equal(res.result.temporary_password, undefined);
  });
});

describe('Alta de empleado con antigüedad', () => {
  it('abre su periodo de vacaciones al darlo de alta, sin esperar al proceso diario', async () => {
    const twoYearsAgo = new Date(Date.now() - 2 * 365 * 86400000).toISOString().slice(0, 10);

    const res = await newEmployee('9007', { start_date: twoYearsAgo });
    const periods = await db('vacation_entitlements').where({ employee_id: res.result.employee_id, status: 'active' });

    assert.equal(res.statusCode, 201);
    assert.equal(periods.length, 1);
  });

  it('a quien aún no cumple su primer año no le abre periodo: se abre el día de su aniversario', async () => {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const res = await newEmployee('9008', { start_date: yesterday });

    const periods = await db('vacation_entitlements').where('employee_id', res.result.employee_id);
    assert.equal(res.statusCode, 201);
    assert.equal(periods.length, 0);
  });
});

describe('Contraseña temporal vencida', () => {
  it('rechaza el login y pide acudir a RH', async (t) => {
    const send = capture(t);
    const created = await newEmployee('9010', { email: 'v.mora@jo.com.mx' });
    await db('users')
      .where('user_id', created.result.account.user_id)
      .update({ temporary_password_expires_at: new Date(Date.now() - 1000).toISOString() });

    const res = await login('v.mora@jo.com.mx', lastPassword(send));
    assert.equal(res.statusCode, 403);
    assert.equal(res.result.error.code, 'TEMPORARY_PASSWORD_EXPIRED');
  });
});

describe('POST /employees/{id}/access', () => {
  it('pide el correo cuando el empleado no tiene cuenta', async () => {
    const res = await call('POST', '/api/v1/employees/2/access');
    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'EMAIL_REQUIRED');
  });

  it('crea la cuenta y luego reenvía una temporal nueva', async (t) => {
    const send = capture(t);
    const created = await call('POST', '/api/v1/employees/2/access', { email: 'm.garcia@jo.com.mx' });
    assert.equal(created.statusCode, 200);
    assert.equal(created.result.temporary_password, undefined);
    const first = lastPassword(send);
    const session = await login('m.garcia@jo.com.mx', first);
    assert.equal(session.statusCode, 200);

    const renewed = await call('POST', '/api/v1/employees/2/access');
    assert.equal(renewed.statusCode, 200);
    assert.equal(renewed.result.temporary_password, undefined);
    const second = lastPassword(send);
    assert.notEqual(second, first);

    assert.equal((await login('m.garcia@jo.com.mx', first)).statusCode, 401);
    assert.equal((await login('m.garcia@jo.com.mx', second)).statusCode, 200);

    const refresh = await call('POST', '/api/v1/auth/refresh', { refreshToken: session.result.refreshToken }, null);
    assert.equal(refresh.statusCode, 401);
  });

  it('el detalle del empleado muestra su cuenta', async () => {
    const res = await call('GET', '/api/v1/employees/2');
    assert.equal(res.result.account.email, 'm.garcia@jo.com.mx');
    assert.equal(res.result.account.must_change_password, true);
  });

  it('no toca cuentas administrativas', async () => {
    const res = await call('POST', '/api/v1/employees/5/access');
    assert.equal(res.statusCode, 409);
    assert.equal(res.result.error.code, 'ACCOUNT_NOT_EMPLOYEE');
  });

  it('respeta las sedes de RH', async () => {
    const res = await call('POST', '/api/v1/employees/6/access', { email: 'l.sanchez@jo.com.mx' });
    assert.equal(res.statusCode, 404);
  });

  it('no envía acceso a empleados eliminados', async () => {
    await db('employees').where('employee_id', 3).update({ status: 'inactive' });
    const res = await call('POST', '/api/v1/employees/3/access', { email: 'c.ramirez@jo.com.mx' });
    await db('employees').where('employee_id', 3).update({ status: 'active' });
    assert.equal(res.statusCode, 404);
  });

  it('un Empleado no puede enviar accesos', async () => {
    const employee = (await login('j.perez@jo.com.mx', PASSWORD)).result.accessToken;
    const res = await call('POST', '/api/v1/employees/4/access', { email: 'a.torres@jo.com.mx' }, employee);
    assert.equal(res.statusCode, 403);
  });
});

describe('Correo con el acceso del empleado', () => {
  it('manda al empleado sus datos, la contraseña temporal y el nombre de su empresa', async (t) => {
    const send = capture(t);

    const res = await newEmployee('9020', { email: 'e.correo@jo.com.mx' });

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.email_sent, true);
    const [mail] = mailsOf(send);
    assert.equal(mail.to, 'e.correo@jo.com.mx');
    assert.ok(mail.html.includes(passwordIn(mail)));
    assert.ok(mail.html.includes('JUÁREZ DE ORIENTE S.A. DE C.V.'));
  });

  it('trae el periodo vigente de quien ya cumplió su primer año', async (t) => {
    const send = capture(t);
    t.mock.method(accessNotifier, 'today', () => '2026-06-15');

    await newEmployee('9024', { email: 'e.periodo@jo.com.mx', start_date: '2024-05-01' });

    assert.match(mailsOf(send)[0].text, /Tu periodo de vacaciones va del 1 de mayo de 2026 al 30 de abril de 2027\./);
  });

  it('a quien aún no cumple su primer año le dice el periodo que abre en su aniversario', async (t) => {
    const send = capture(t);
    t.mock.method(accessNotifier, 'today', () => '2026-06-15');

    await newEmployee('9025', { email: 'e.nuevo@jo.com.mx', start_date: '2026-03-22' });

    assert.match(mailsOf(send)[0].text, /Tu periodo de vacaciones va del 22 de marzo de 2027 al 21 de marzo de 2028\./);
  });

  it('conserva el acceso y avisa que no se envió si el correo falla, sin mostrar la contraseña', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(mailer, 'send', async () => {
      throw new Error('Fallo de envío');
    });

    const res = await newEmployee('9021', { email: 'e.fallo@jo.com.mx' });

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.email_sent, false);
    assert.equal(res.result.temporary_password, undefined);
    assert.equal(res.result.account.email, 'e.fallo@jo.com.mx');
  });

  it('al reenviar el acceso manda otro correo con la contraseña nueva', async (t) => {
    const created = await newEmployee('9022', { email: 'e.reenvio@jo.com.mx' });
    const send = capture(t);

    const renewed = await call('POST', `/api/v1/employees/${created.result.employee_id}/access`);

    assert.equal(renewed.statusCode, 200);
    assert.equal(renewed.result.email_sent, true);
    assert.equal((await login('e.reenvio@jo.com.mx', lastPassword(send))).statusCode, 200);
  });

  it('no manda nada si el empleado se da de alta sin correo', async (t) => {
    const send = capture(t);

    const res = await newEmployee('9023');

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.email_sent, undefined);
    assert.equal(send.mock.callCount(), 0);
  });
});
