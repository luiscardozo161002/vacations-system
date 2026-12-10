require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');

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
      '"NÚMERO DE TRABAJADOR","NOMBRE COMPLETO","NÚMERO DE AVISO DE AUSENCIA","MOTIVO","FECHA INICIO DE AUSENCIA","FECHA FIN DE AUSENCIA","HORA INICIO DE AUSENCIA","HORA FIN DE AUSENCIA","OBSERVACIONES"'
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
    assert.ok(rows.slice(1).every((row) => /"\d{2}\/\d{2}\/\d{4}","\d{2}\/\d{2}\/\d{4}","(\d{2}:\d{2})?","(\d{2}:\d{2})?","[^"]*"$/.test(row)));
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
