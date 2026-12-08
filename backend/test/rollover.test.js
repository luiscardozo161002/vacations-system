require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const mailer = require('../src/lib/mailer');
const birthdays = require('../src/plugins/employees/birthdays');
const { addDays, openOrNextPeriod } = require('../src/lib/periods');

const PASSWORD = 'Vacaciones2026!';
const JUAN = 1;
const NEW_HIRE = 10;
const VACATION = 5;
const RH_USER_ID = 2;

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
});

after(async () => {
  await db.seed.run();
  await server.stop();
  await db.destroy();
});

const call = (role, method, url, payload) =>
  server.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${tokens[role]}` } });

const generate = async (date) => (await call('SUPERUSER', 'POST', '/vacation-entitlements/generate', date ? { date } : undefined)).result;

const notificationsOf = (userId, kind) => db('notifications').where({ user_id: userId, kind }).select('title', 'body');

const sentTo = (send, address) => send.mock.calls.map((call) => call.arguments[0]).filter((mail) => mail.to === address);

describe('POST /vacation-entitlements/generate', () => {
  it('solo el Superusuario lo corre', async () => {
    assert.equal((await call('USER', 'POST', '/vacation-entitlements/generate')).statusCode, 403);
  });

  it('no cambia nada si los periodos ya existen y es idempotente', async () => {
    const { today } = await db.first(db.raw("to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today"));
    await generate(today);
    const second = await generate(today);

    assert.deepEqual([second.created, second.expired, second.reminders], [0, 0, 0]);
  });

  it('quien no cumple su primer año no recibe periodo hasta el día de su aniversario', async () => {
    const { start_date: hired } = await db('employees').where({ employee_id: NEW_HIRE }).first('start_date');
    const first = openOrNextPeriod(hired, hired);

    await generate(addDays(first.start, -1));
    assert.equal(await db('vacation_entitlements').where({ employee_id: NEW_HIRE }).first(), undefined);

    await generate(first.start);
    const period = await db('vacation_entitlements').where({ employee_id: NEW_HIRE }).first();
    assert.deepEqual(
      [period.period_start, period.period_end, period.years_of_service, period.total_days],
      [first.start, first.end, 1, 12]
    );
  });

  it('un mes antes de que venza el periodo avisa los días que quedan al empleado y a quien tiene su sede a cargo, una sola vez', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});
    const { total_days, used_days, period_end } = await db('vacation_entitlements')
      .where({ employee_id: JUAN, status: 'active' })
      .first('total_days', 'used_days', 'period_end');

    await generate(addDays(period_end, -31));
    assert.equal((await notificationsOf(4, 'period_expiring')).length, 0);

    await generate(addDays(period_end, -30));
    await generate(addDays(period_end, -30));

    const mine = await notificationsOf(4, 'period_expiring');
    const team = await notificationsOf(RH_USER_ID, 'team_period_expiring');
    assert.equal(mine.length, 1);
    assert.match(mine[0].body, new RegExp(`^Te quedan ${total_days - used_days} días y vencen el `));
    assert.ok(team.some((reminder) => reminder.body.startsWith('A Juan Perez Lopez le quedan ')));
    assert.equal(sentTo(send, 'j.perez@jo.com.mx').length, 1);
    assert.match(sentTo(send, 'j.perez@jo.com.mx')[0].text, /Este correo es automático/);
  });

  it('el día del aniversario abre el nuevo periodo con un año más de antigüedad, cancela pendientes viejas y no arrastra días', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});
    const { start_date: hired } = await db('employees').where({ employee_id: JUAN }).first('start_date');
    const old = openOrNextPeriod(hired, '2026-12-01');
    await db('notifications').where({ kind: 'period_opened' }).orWhere({ kind: 'team_period_opened' }).del();
    await db('notices').where({ employee_id: JUAN }).update({ entitlement_id: null });
    await db('vacation_entitlements').where({ employee_id: JUAN }).del();
    await db('vacation_entitlements').insert({
      employee_id: JUAN,
      period_year: 2026,
      years_of_service: 1,
      rule_id: 1,
      total_days: 12,
      period_start: old.start,
      period_end: old.end,
    });
    const [{ notice_id: pendingId }] = await db('notices')
      .insert({
        employee_id: JUAN,
        reason_id: VACATION,
        kind: 'request',
        status: 'pending',
        absence_start_date: old.end,
        absence_end_date: old.end,
      })
      .returning('notice_id');
    const anniversary = addDays(old.end, 1);

    const summary = await generate(anniversary);

    const periods = await db('vacation_entitlements').where({ employee_id: JUAN }).orderBy('period_start').select();
    const current = periods[periods.length - 1];
    assert.ok(summary.created >= 1);
    assert.equal(periods[periods.length - 2].status, 'inactive');
    assert.deepEqual([current.period_start, current.years_of_service, current.total_days, current.used_days], [anniversary, 2, 14, 0]);
    assert.equal((await db('notices').where({ notice_id: pendingId }).first('status')).status, 'cancelled');
    const mine = await notificationsOf(4, 'period_opened');
    const team = await notificationsOf(RH_USER_ID, 'team_period_opened');
    assert.equal(mine.length, 1);
    assert.match(mine[0].body, /tienes 14 días/);
    assert.ok(team.some((notice) => notice.body.startsWith('A Juan Perez Lopez se le abrieron 14 días')));
    assert.equal(sentTo(send, 'j.perez@jo.com.mx').length, 1);
    assert.match(sentTo(send, 'j.perez@jo.com.mx')[0].text, /Hoy se abrió tu periodo de vacaciones: tienes 14 días/);

    await generate(anniversary);
    assert.equal((await notificationsOf(4, 'period_opened')).length, 1);
    assert.equal(sentTo(send, 'j.perez@jo.com.mx').length, 1);
  });
});

describe('Felicitación de cumpleaños', () => {
  it('felicita por correo y en el sistema, una sola vez, a quien cumple años ese día', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});

    assert.equal(await birthdays.run('2027-03-14'), 1);
    assert.equal(await birthdays.run('2027-03-14'), 0);

    const [mail] = sentTo(send, 'j.perez@jo.com.mx');
    assert.equal(mail.subject, '¡Feliz cumpleaños!');
    assert.match(mail.text, /Este correo es automático/);
    assert.equal((await notificationsOf(4, 'birthday')).length, 1);
  });

  it('no manda nada un día en que nadie cumple años', async (t) => {
    const send = t.mock.method(mailer, 'send', () => {});

    assert.equal(await birthdays.run('2027-01-02'), 0);
    assert.equal(send.mock.callCount(), 0);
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
