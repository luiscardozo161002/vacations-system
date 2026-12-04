require('./env');

const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');

const PASSWORD = 'Vacaciones2026!';
const EMPLOYEE_ID = 1;
const WORK_COMMISSION = 4;
const MONDAY = '2027-03-01';
const TUESDAY = '2027-03-02';
const WEDNESDAY = '2027-03-03';

let server;
let token;

before(async () => {
  server = await createServer();
  await server.initialize();
  const res = await server.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: 'j.perez@jo.com.mx', password: PASSWORD },
  });
  token = res.result.accessToken;
});

beforeEach(() => db('notices').where('employee_id', EMPLOYEE_ID).del());

after(async () => {
  await server.stop();
  await db.destroy();
});

const call = (method, url, payload) =>
  server.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${token}` } });

const request = (start, end = start, extra = {}) => ({
  employee_id: EMPLOYEE_ID,
  reason_id: WORK_COMMISSION,
  absence_start_date: start,
  absence_end_date: end,
  ...extra,
});

describe('Horas de una solicitud', () => {
  it('pide la hora de fin cuando solo se escribe la de inicio', async () => {
    const res = await call('POST', '/notices', request(MONDAY, MONDAY, { absence_start_time: '09:00' }));

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'INCOMPLETE_HOURS');
    assert.match(res.result.error.message, /hora de inicio y la de fin/);
  });

  it('pide la hora de inicio cuando solo se escribe la de fin', async () => {
    const res = await call('POST', '/notices', request(MONDAY, MONDAY, { absence_end_time: '11:00' }));

    assert.equal(res.result.error.code, 'INCOMPLETE_HOURS');
  });

  it('no acepta horas en un rango de varios días', async () => {
    const res = await call(
      'POST',
      '/notices',
      request(MONDAY, TUESDAY, { absence_start_time: '09:00', absence_end_time: '11:00' })
    );

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'HOURS_NEED_SINGLE_DAY');
    assert.match(res.result.error.message, /mismo día/);
  });

  it('el aviso previo explica el mismo problema sin guardar nada', async () => {
    const res = await call('POST', '/notices/preview', request(MONDAY, MONDAY, { absence_start_time: '09:00' }));

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.error.code, 'INCOMPLETE_HOURS');
    assert.equal(await db('notices').where('employee_id', EMPLOYEE_ID).count('* as n').first().then((row) => Number(row.n)), 0);
  });
});

describe('Fechas que se cruzan', () => {
  it('rechaza una solicitud que se cruza con otra pendiente y dice con cuál', async () => {
    await call('POST', '/notices', request(MONDAY, TUESDAY));

    const res = await call('POST', '/notices', request(TUESDAY, WEDNESDAY));

    assert.equal(res.statusCode, 409);
    assert.equal(res.result.error.code, 'DATES_OVERLAP');
    assert.match(res.result.error.message, new RegExp(`${MONDAY} al ${TUESDAY}`));
  });

  it('el aviso previo muestra el cruce antes de enviar', async () => {
    await call('POST', '/notices', request(MONDAY));

    const res = await call('POST', '/notices/preview', request(MONDAY));

    assert.equal(res.result.error.code, 'DATES_OVERLAP');
  });

  it('cuando la solicitud es de un solo día lo dice sin repetir la fecha', async () => {
    await call('POST', '/notices', request(MONDAY));

    const res = await call('POST', '/notices', request(MONDAY));

    assert.equal(res.result.error.message, `Ya hay una solicitud el ${MONDAY} que se cruza con esas fechas`);
  });

  it('un día completo tampoco puede caer sobre horas ya pedidas', async () => {
    await call('POST', '/notices', request(MONDAY, MONDAY, { absence_start_time: '09:00', absence_end_time: '11:00' }));

    const res = await call('POST', '/notices', request(MONDAY));

    assert.equal(res.result.error.code, 'DATES_OVERLAP');
  });

  it('dos horarios distintos del mismo día siguen siendo válidos', async () => {
    const first = await call('POST', '/notices', request(MONDAY, MONDAY, { absence_start_time: '08:00', absence_end_time: '10:00' }));
    const second = await call('POST', '/notices', request(MONDAY, MONDAY, { absence_start_time: '11:00', absence_end_time: '13:00' }));

    assert.equal(first.statusCode, 201);
    assert.equal(second.statusCode, 201);
  });

  it('una solicitud cancelada libera las fechas', async () => {
    const first = await call('POST', '/notices', request(MONDAY, TUESDAY));
    await call('POST', `/notices/${first.result.notice_id}/cancel`);

    const res = await call('POST', '/notices', request(MONDAY, TUESDAY));

    assert.equal(res.statusCode, 201);
  });

  it('al editar una solicitud no choca consigo misma', async () => {
    const created = await call('POST', '/notices', request(MONDAY, TUESDAY));

    const admin = (
      await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'sysadmin@grupo-jo.com', password: PASSWORD } })
    ).result.accessToken;
    const res = await server.inject({
      method: 'PATCH',
      url: `/api/v1/notices/${created.result.notice_id}`,
      payload: { absence_end_date: WEDNESDAY },
      headers: { authorization: `Bearer ${admin}` },
    });

    assert.equal(res.statusCode, 200);
  });
});
