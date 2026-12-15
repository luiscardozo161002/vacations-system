require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const employeeDetails = require('../src/lib/employee-details');
const { splitHours } = require('../src/lib/balance');

const PASSWORD = 'Vacaciones2026!';

let server;
const tokens = {};

const login = async (email) => {
  const res = await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password: PASSWORD } });
  return res.result.accessToken;
};

const download = (role, query = '') =>
  server.inject({ url: `/api/v1/notices/export${query}`, headers: { authorization: `Bearer ${tokens[role]}` } });

const lines = (res) => res.payload.replace(/^\u{FEFF}/u, '').split('\r\n');

before(async () => {
  await db.seed.run();
  server = await createServer();
  await server.initialize();
  tokens.SUPERUSER = await login('sysadmin@grupo-jo.com');
  tokens.USER = await login('r.jimenez@jo.com.mx');
  tokens.EMPLOYEE = await login('j.perez@jo.com.mx');
});

after(async () => {
  await server.stop();
  await db.destroy();
});

describe('GET /notices/export', () => {
  it('descarga un CSV con los avisos de ausencia', async () => {
    const res = await download('SUPERUSER');
    const rows = lines(res);
    const total = await db('notices').count('* as total').first();

    assert.equal(res.statusCode, 200);
    assert.match(res.headers['content-type'], /^text\/csv/);
    assert.match(res.headers['content-disposition'], /attachment; filename="avisos-\d{4}-\d{2}-\d{2}\.csv"/);
    assert.equal(
      rows[0],
      '"NÚMERO DE TRABAJADOR","NOMBRE COMPLETO","NÚMERO DE AVISO DE AUSENCIA","MOTIVO","FECHA INICIO DE AUSENCIA","FECHA FIN DE AUSENCIA","HORA INICIO DE AUSENCIA","HORA FIN DE AUSENCIA","DÍAS OTORGADOS","DÍAS USADOS","DÍAS DISPONIBLES","HORAS USADAS","HORAS DISPONIBLES","OBSERVACIONES"'
    );
    assert.equal(rows.length - 1, Number(total.total));
  });

  it('trae primero los avisos más recientes y sus observaciones', async () => {
    const dates = lines(await download('SUPERUSER'))
      .slice(1)
      .map((row) => row.split('","')[4].split('/').reverse().join('-'));

    assert.deepEqual(dates, [...dates].sort().reverse());
  });

  it('respeta los filtros y escribe fechas y horas legibles', async () => {
    const notice = await db('notices').whereNotNull('absence_start_time').first('notice_id', 'employee_id');
    if (!notice) return;
    const rows = lines(await download('SUPERUSER', `?employee_id=${notice.employee_id}`));

    assert.ok(rows.length > 1);
    assert.ok(rows.slice(1).every((row) => /"\d{2}\/\d{2}\/\d{4}","\d{2}\/\d{2}\/\d{4}","(\d{2}:\d{2})?","(\d{2}:\d{2})?",("[\d.]*",){5}"[^"]*"$/.test(row)));
  });

  it('trae en cada aviso de vacaciones el saldo con el que quedó y deja en blanco los demás', async () => {
    const { reason_id: vacation } = await db('reasons').where('affects_vacation_balance', true).first('reason_id');
    const { reason_id: other } = await db('reasons').where('affects_vacation_balance', false).first('reason_id');
    const { entitlement_id: entitlementId } = await db('vacation_entitlements')
      .where({ employee_id: 1, status: 'active' })
      .first('entitlement_id');
    await db('vacation_entitlements').where('entitlement_id', entitlementId).update({ total_days: 12, used_days: 5, used_hours: 0 });

    const notice = (reasonId, start, status, days, linked) => ({
      employee_id: 1,
      reason_id: reasonId,
      kind: 'notice',
      status,
      absence_start_date: start,
      absence_end_date: start,
      days_taken: days,
      hours_taken: 0,
      entitlement_id: linked ? entitlementId : null,
    });
    const ids = (
      await db('notices')
        .insert([
          notice(vacation, '2031-03-03', 'approved', 2, true),
          notice(vacation, '2031-03-10', 'approved', 3, true),
          notice(other, '2031-03-11', 'approved', 1, false),
          notice(vacation, '2031-03-12', 'pending', 1, false),
        ])
        .returning('notice_id')
    ).map((row) => row.notice_id ?? row);

    const byId = new Map(
      lines(await download('SUPERUSER', '?employee_id=1'))
        .slice(1)
        .map((row) => row.replace(/^"|"$/g, '').split('","'))
        .map((cells) => [Number(cells[2]), cells.slice(8, 13)])
    );
    await db('notices').whereIn('notice_id', ids).delete();

    assert.deepEqual(byId.get(ids[0]), ['12', '2', '10', '0', '0']);
    assert.deepEqual(byId.get(ids[1]), ['12', '5', '7', '0', '0']);
    assert.deepEqual(byId.get(ids[2]), ['', '', '', '', '']);
    assert.deepEqual(byId.get(ids[3]), ['', '', '', '', '']);
  });

  it('el saldo de un aviso cuenta las horas ya usadas y lo que queda en horas', async () => {
    const { reason_id: vacation } = await db('reasons').where('affects_vacation_balance', true).first('reason_id');
    const { entitlement_id: entitlementId } = await db('vacation_entitlements')
      .where({ employee_id: 1, status: 'active' })
      .first('entitlement_id');
    const { daily_hours: dailyHours } = (await employeeDetails.find([1])).get(1);
    await db('vacation_entitlements').where('entitlement_id', entitlementId).update({ total_days: 12, used_days: 5, used_hours: 2 });
    const [{ notice_id: id }] = await db('notices')
      .insert({
        employee_id: 1,
        reason_id: vacation,
        kind: 'notice',
        status: 'approved',
        absence_start_date: '2031-04-01',
        absence_end_date: '2031-04-01',
        days_taken: 0,
        hours_taken: 2,
        entitlement_id: entitlementId,
      })
      .returning('notice_id');
    const available = splitHours(12 * dailyHours - (5 * dailyHours + 2), dailyHours);

    const cells = lines(await download('SUPERUSER', '?employee_id=1'))
      .slice(1)
      .map((row) => row.replace(/^"|"$/g, '').split('","'))
      .find((row) => Number(row[2]) === id);
    await db('notices').where('notice_id', id).delete();

    assert.deepEqual(cells.slice(8, 13), ['12', '5', String(available.days), '2', String(available.hours)]);
  });

  it('el usuario de RH solo recibe los avisos de sus sedes', async () => {
    const outside = await db('notices as n')
      .join('employees as e', 'e.employee_id', 'n.employee_id')
      .join('departments as d', 'd.department_id', 'e.department_id')
      .join('branches as b', 'b.branch_id', 'd.branch_id')
      .whereNot('b.code', 'JOR_CAMP')
      .select('n.notice_id');
    const ids = new Set(lines(await download('USER')).slice(1).map((row) => row.split('","')[2]));

    for (const { notice_id: id } of outside) assert.equal(ids.has(String(id)), false);
  });

  it('el Empleado no puede exportar avisos', async () => {
    assert.equal((await download('EMPLOYEE')).statusCode, 403);
  });
});
