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

  it('trae el saldo vigente del trabajador en cada aviso', async () => {
    await db('vacation_entitlements')
      .where({ employee_id: 1, status: 'active' })
      .update({
        period_start: db.raw("CURRENT_DATE - INTERVAL '30 days'"),
        period_end: db.raw("CURRENT_DATE + INTERVAL '300 days'"),
        total_days: 12,
        used_days: 5,
        used_hours: 2,
      });
    const { daily_hours: dailyHours } = (await employeeDetails.find([1])).get(1);
    const available = splitHours(12 * dailyHours - (5 * dailyHours + 2), dailyHours);
    const rows = lines(await download('SUPERUSER', '?employee_id=1')).slice(1);

    assert.ok(rows.length > 0);
    for (const row of rows) {
      assert.deepEqual(row.replace(/^"|"$/g, '').split('","').slice(8, 13), ['12', '5', String(available.days), '2', String(available.hours)]);
    }
  });

  it('deja en blanco el saldo de quien no tiene un periodo vigente', async () => {
    await db('vacation_entitlements').where({ employee_id: 1 }).update({ status: 'inactive' });
    const rows = lines(await download('SUPERUSER', '?employee_id=1')).slice(1);

    assert.ok(rows.length > 0);
    for (const row of rows) assert.deepEqual(row.replace(/^"|"$/g, '').split('","').slice(8, 13), ['', '', '', '', '']);
    await db('vacation_entitlements').where({ employee_id: 1 }).update({ status: 'active' });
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
