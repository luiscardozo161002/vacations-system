require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const rollover = require('../src/plugins/vacation-entitlements/rollover');
const expirationReminder = require('../src/plugins/vacation-entitlements/expiration-reminder');
const clearNotifications = require('../src/db/migrations/20261228090000_clear_advanced_expiring_notifications');
const { addDays, anniversaryPeriod } = require('../src/lib/periods');

const PASSWORD = 'Vacaciones2026!';
const EMPLOYEE = 1;
const OTHER_BRANCH_EMPLOYEE = 6;
const VACATION = 5;
const OWN_DAYS = 12;

let server;
const tokens = {};

const login = async (email) => {
  const res = await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password: PASSWORD } });
  return res.result.accessToken;
};

const call = (role, method, url, payload) =>
  server.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${tokens[role]}` } });

const iso = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const mondayInTwoWeeks = () => {
  const day = new Date();
  day.setDate(day.getDate() + 14);
  while (day.getDay() !== 1) day.setDate(day.getDate() + 1);
  return day;
};

const monday = mondayInTwoWeeks();
const friday = new Date(monday);
friday.setDate(friday.getDate() + 4);

const week = { employee_id: EMPLOYEE, reason_id: VACATION, absence_start_date: iso(monday), absence_end_date: iso(friday) };

const entitlementOf = (employeeId) => db('vacation_entitlements').where({ employee_id: employeeId, status: 'active' }).first();

const exhaust = (entitlementId) =>
  db('vacation_entitlements')
    .where('entitlement_id', entitlementId)
    .update({
      period_start: db.raw("CURRENT_DATE - INTERVAL '30 days'"),
      period_end: db.raw("CURRENT_DATE + INTERVAL '300 days'"),
      total_days: OWN_DAYS,
      advanced_days: 0,
      used_days: OWN_DAYS,
      used_hours: 0,
    });

let entitlement;

before(async () => {
  await db.seed.run();
  server = await createServer();
  await server.initialize();
  tokens.SUPERUSER = await login('sysadmin@grupo-jo.com');
  tokens.USER = await login('r.jimenez@jo.com.mx');
  tokens.EMPLOYEE = await login('j.perez@jo.com.mx');
  entitlement = await entitlementOf(EMPLOYEE);
  await exhaust(entitlement.entitlement_id);
});

after(async () => {
  await server.stop();
  await db.destroy();
});

describe('Adelanto de días del siguiente periodo', () => {
  it('con el saldo agotado la solicitud no cabe', async () => {
    const res = await call('USER', 'POST', '/notices/preview', week);

    assert.equal(res.result.error.code, 'INSUFFICIENT_BALANCE');
  });

  it('el empleado no puede adelantar días', async () => {
    const res = await call('EMPLOYEE', 'POST', `/vacation-entitlements/${entitlement.entitlement_id}/advance`);

    assert.equal(res.statusCode, 403);
  });

  it('RH no adelanta los días de un trabajador de otra sede', async () => {
    const other = await entitlementOf(OTHER_BRANCH_EMPLOYEE);
    const res = await call('USER', 'POST', `/vacation-entitlements/${other.entitlement_id}/advance`);

    assert.equal(res.statusCode, 404);
    assert.equal((await entitlementOf(OTHER_BRANCH_EMPLOYEE)).advanced_days, 0);
  });

  it('RH adelanta los días del siguiente periodo y queda en la auditoría', async () => {
    const res = await call('USER', 'POST', `/vacation-entitlements/${entitlement.entitlement_id}/advance`);
    const event = await db('auth_audit_log').where('event_type', 'BALANCE_ADVANCED').orderBy('log_id', 'desc').first();

    assert.equal(res.statusCode, 200);
    assert.ok(res.result.advanced_days > 0);
    assert.equal(res.result.total_days, OWN_DAYS + res.result.advanced_days);
    assert.equal(res.result.used_days, OWN_DAYS);
    assert.ok(event);
  });

  it('con los días adelantados la solicitud ya cabe y se puede registrar', async () => {
    const preview = await call('USER', 'POST', '/notices/preview', week);
    const created = await call('USER', 'POST', '/notices', week);

    assert.equal(preview.result.error, null);
    assert.equal(preview.result.balance.advanced_days > 0, true);
    assert.equal(created.statusCode, 201);
    assert.equal((await entitlementOf(EMPLOYEE)).used_days, OWN_DAYS + created.result.days_taken);
  });

  it('no se pueden adelantar dos veces', async () => {
    const res = await call('USER', 'POST', `/vacation-entitlements/${entitlement.entitlement_id}/advance`);

    assert.equal(res.statusCode, 409);
    assert.equal(res.result.error.code, 'ALREADY_ADVANCED');
  });

  describe('aviso de vacaciones por vencer', () => {
    const period = { reminderFrom: '2000-01-01', end: '2999-01-01' };
    let sent;
    let original;

    before(() => {
      original = expirationReminder.remind;
      expirationReminder.remind = async (_employee, reminder) => {
        sent = reminder;
        return true;
      };
    });

    after(() => {
      expirationReminder.remind = original;
    });

    const remind = async (usedDays) => {
      sent = null;
      const current = await entitlementOf(EMPLOYEE);
      await db('vacation_entitlements').where('entitlement_id', current.entitlement_id).update({ used_days: usedDays, used_hours: 0 });
      await rollover.remindExpiration({ employee_id: EMPLOYEE }, period, current.entitlement_id, '2026-12-28');
      return sent;
    };

    it('solo avisa los días del propio periodo, no los adelantados', async () => {
      const reminder = await remind(OWN_DAYS - 2);

      assert.equal(reminder.left, '2 días');
    });

    it('si ya usó sus días y solo quedan adelantados no avisa que vencen', async () => {
      assert.equal(await remind(OWN_DAYS + 3), null);
    });
  });

  it('la migración borra los avisos de vencimiento de quien ya usó sus días y solo conserva los de los demás', async () => {
    await db('vacation_entitlements').where('entitlement_id', entitlement.entitlement_id).update({ used_days: OWN_DAYS + 3, used_hours: 0 });
    const current = await entitlementOf(EMPLOYEE);
    const other = await entitlementOf(OTHER_BRANCH_EMPLOYEE);
    const worker = await db('users').where('employee_id', EMPLOYEE).first('user_id');
    const reviewer = await db('users').where('email', 'r.jimenez@jo.com.mx').first('user_id');
    const notification = (user_id, kind, reference) => ({ user_id, kind, reference, title: 'Vence', body: 'Vence' });
    await db('notifications').insert([
      notification(worker.user_id, 'period_expiring', current.period_end),
      notification(reviewer.user_id, 'team_period_expiring', `${EMPLOYEE}:${current.period_end}`),
      notification(reviewer.user_id, 'team_period_expiring', `${OTHER_BRANCH_EMPLOYEE}:${other.period_end}`),
    ]);

    await clearNotifications.up(db);
    const left = await db('notifications').whereIn('kind', ['period_expiring', 'team_period_expiring']).pluck('reference');

    assert.deepEqual(left, [`${OTHER_BRANCH_EMPLOYEE}:${other.period_end}`]);
  });

  it('al abrir el siguiente periodo se descuentan los días adelantados que ya se usaron', async () => {
    const current = await entitlementOf(EMPLOYEE);
    const { start_date: startDate } = await db('employees').where('employee_id', EMPLOYEE).first('start_date');
    const next = anniversaryPeriod(startDate, current.years_of_service + 1);
    await db('vacation_entitlements')
      .where('entitlement_id', current.entitlement_id)
      .update({ period_end: addDays(next.start, -1), used_days: OWN_DAYS + 3, used_hours: 0 });

    await rollover.openPeriod({ employee_id: EMPLOYEE }, next, false);
    const opened = await db('vacation_entitlements').where({ employee_id: EMPLOYEE, period_start: next.start }).first();
    await db('vacation_entitlements').where('entitlement_id', opened.entitlement_id).del();

    assert.equal(opened.used_days, 3);
    assert.equal(opened.advanced_days, 0);
  });
});
