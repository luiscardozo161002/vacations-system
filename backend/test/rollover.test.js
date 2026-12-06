require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const { addDays } = require('../src/lib/periods');

const PASSWORD = 'Vacaciones2026!';
const JUAN = 1;
const NEW_HIRE = 10;
const VACATION = 5;

const MID_YEAR = '2026-06-15';
const PERIOD_END = '2026-12-11';

let server;
const tokens = {};

const login = async (email) => {
  const res = await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password: PASSWORD } });
  return res.result.accessToken;
};

before(async () => {
  await db.seed.run();
  server = await createServer();
  await server.initialize();
  tokens.SUPERUSER = await login('sysadmin@grupo-jo.com');
  tokens.USER = await login('r.jimenez@jo.com.mx');
  tokens.EMPLOYEE = await login('j.perez@jo.com.mx');
  await db('vacation_entitlements')
    .where({ employee_id: JUAN, status: 'active' })
    .update({ period_year: 2026, period_start: '2026-01-01', period_end: PERIOD_END, years_of_service: 1, rule_id: 1, total_days: 12 });
});

after(async () => {
  await db.seed.run();
  await server.stop();
  await db.destroy();
});

const call = (role, method, url, payload) =>
  server.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${tokens[role]}` } });

const generate = async (date) => (await call('SUPERUSER', 'POST', '/vacation-entitlements/generate', date ? { date } : undefined)).result;

const juanNotifications = (kind) => db('notifications').where({ user_id: 4, kind }).select('title', 'body');

describe('POST /vacation-entitlements/generate', () => {
  it('solo el Superusuario lo corre', async () => {
    assert.equal((await call('USER', 'POST', '/vacation-entitlements/generate')).statusCode, 403);
  });

  it('no cambia nada si los periodos ya existen y es idempotente', async () => {
    await generate(MID_YEAR);
    const second = await generate(MID_YEAR);

    assert.deepEqual([second.created, second.expired, second.reminders], [0, 0, 0]);
  });

  it('un empleado de nuevo ingreso recibe su periodo desde su fecha de ingreso hasta el 11 de diciembre', async () => {
    await db('vacation_entitlements').where({ employee_id: NEW_HIRE }).del();

    await generate(MID_YEAR);

    const period = await db('vacation_entitlements').where({ employee_id: NEW_HIRE }).first();
    assert.deepEqual(
      [period.period_start, period.period_end, period.years_of_service, period.total_days],
      ['2026-02-01', PERIOD_END, 1, 12]
    );
  });

  it('una semana antes de que venza el periodo avisa los días que quedan, una sola vez', async () => {
    const reminderDay = addDays(PERIOD_END, -6);
    const { total_days, used_days } = await db('vacation_entitlements')
      .where({ employee_id: JUAN, status: 'active' })
      .first('total_days', 'used_days');
    await generate(reminderDay);
    await generate(reminderDay);

    const reminders = await juanNotifications('period_expiring');
    assert.equal(reminders.length, 1);
    assert.match(reminders[0].body, new RegExp(`^Te quedan ${total_days - used_days} días y vencen el `));
  });

  it('entre el vencimiento y el 1 de enero no abre ni avisa nada, solo vence el periodo', async () => {
    await db('vacation_entitlements').where({ employee_id: NEW_HIRE }).del();

    const summary = await generate(addDays(PERIOD_END, 1));

    assert.deepEqual([summary.created, summary.reminders], [0, 0]);
    assert.ok(summary.expired >= 1);
    assert.equal(await db('vacation_entitlements').where({ employee_id: NEW_HIRE }).first(), undefined);
  });

  it('el 1 de enero abre el nuevo periodo con los días de un año más de antigüedad, cancela pendientes viejas y no arrastra días', async () => {
    const oldDay = addDays(PERIOD_END, -3);
    const [{ notice_id: pendingId }] = await db('notices')
      .insert({
        employee_id: JUAN,
        reason_id: VACATION,
        kind: 'request',
        status: 'pending',
        absence_start_date: oldDay,
        absence_end_date: oldDay,
      })
      .returning('notice_id');

    const newYear = '2027-01-01';
    const summary = await generate(newYear);

    const periods = await db('vacation_entitlements').where({ employee_id: JUAN }).orderBy('period_start').select();
    const current = periods[periods.length - 1];
    assert.ok(summary.created >= 1);
    assert.equal(periods[0].status, 'inactive');
    assert.deepEqual([current.period_start, current.years_of_service, current.total_days, current.used_days], [newYear, 2, 14, 0]);
    assert.equal((await db('notices').where({ notice_id: pendingId }).first('status')).status, 'cancelled');
    assert.equal((await juanNotifications('period_opened')).length, 1);
  });
});

describe('/me/notifications', () => {
  it('el empleado ve sus avisos y los marca como leídos', async () => {
    const mine = await call('EMPLOYEE', 'GET', '/me/notifications');
    assert.ok(mine.result.data.length >= 2);
    assert.equal(mine.result.unread, mine.result.data.length);

    const read = await call('EMPLOYEE', 'POST', '/me/notifications/read');
    assert.equal(read.result.unread, 0);
  });
});
