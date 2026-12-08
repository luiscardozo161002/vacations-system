require('./env');

const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const mailer = require('../src/lib/mailer');

const PASSWORD = 'Vacaciones2026!';
const JUAN = 1;
const WORK_COMMISSION = 4;
const MONDAY = '2027-03-01';

let server;
const tokens = {};

const login = async (email) =>
  (await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password: PASSWORD } })).result.accessToken;

before(async () => {
  server = await createServer();
  await server.initialize();
  tokens.EMPLOYEE = await login('j.perez@jo.com.mx');
  tokens.USER = await login('r.jimenez@jo.com.mx');
});

beforeEach(() => db('notices').where('employee_id', JUAN).del());

after(async () => {
  await server.stop();
  await db.destroy();
});

const call = (role, payload) =>
  server.inject({ method: 'POST', url: '/api/v1/notices', payload, headers: { authorization: `Bearer ${tokens[role]}` } });

const resolve = (role, id, action) =>
  server.inject({ method: 'POST', url: `/api/v1/notices/${id}/${action}`, headers: { authorization: `Bearer ${tokens[role]}` } });

const notice = (employeeId, extra = {}) => ({
  employee_id: employeeId,
  reason_id: WORK_COMMISSION,
  absence_start_date: MONDAY,
  absence_end_date: MONDAY,
  ...extra,
});

describe('Correo al revisar una solicitud nueva', () => {
  it('avisa a quien tiene a cargo la sede del empleado, con motivo y tiempo', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});

    const res = await call('EMPLOYEE', notice(JUAN, { absence_start_time: '09:00', absence_end_time: '11:00' }));

    assert.equal(res.statusCode, 201);
    const mails = send.mock.calls.map((call) => call.arguments[0]);
    assert.deepEqual(mails.map((mail) => mail.to), ['r.jimenez@jo.com.mx']);
    assert.match(mails[0].subject, /Nueva solicitud de Juan Perez Lopez/);
    assert.match(mails[0].text, /Motivo: Comisión De Trabajo/);
    assert.match(mails[0].text, /Tiempo: 2 horas \(de 09:00 a 11:00\)/);
  });

  it('no avisa cuando el aviso lo registra Recursos Humanos', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});

    const res = await call('USER', notice(JUAN));

    assert.equal(res.statusCode, 201);
    assert.equal(send.mock.callCount(), 0);
  });

  it('al aprobarla avisa al empleado que revise su permiso en PDF o pase a Recursos Humanos', async (t) => {
    const { result: created } = await call('EMPLOYEE', notice(JUAN));
    const send = t.mock.method(mailer, 'send', () => {});

    const res = await resolve('USER', created.notice_id, 'approve');

    assert.equal(res.statusCode, 200);
    const mails = send.mock.calls.map((call) => call.arguments[0]);
    assert.deepEqual(mails.map((mail) => mail.to), ['j.perez@jo.com.mx']);
    assert.equal(mails[0].subject, 'Tu solicitud fue aprobada');
    assert.match(mails[0].text, /Motivo: Comisión De Trabajo/);
    assert.match(mails[0].text, /permiso en PDF/);
    assert.match(mails[0].text, /área de Recursos Humanos a recogerlo/);
  });

  it('al rechazarla no manda correo', async (t) => {
    const { result: created } = await call('EMPLOYEE', notice(JUAN));
    const send = t.mock.method(mailer, 'send', () => {});

    const res = await resolve('USER', created.notice_id, 'reject');

    assert.equal(res.statusCode, 200);
    assert.equal(send.mock.callCount(), 0);
  });

  it('si el correo falla la solicitud se guarda igual', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(mailer, 'send', async () => {
      throw new Error('Fallo de envío');
    });

    const res = await call('EMPLOYEE', notice(JUAN));

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.status, 'pending');
  });
});
