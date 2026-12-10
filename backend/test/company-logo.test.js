require('./env');

const fs = require('fs');
const path = require('path');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const createServer = require('../src/server');
const db = require('../src/db');
const config = require('../src/config');
const noticePdf = require('../src/plugins/notices/pdf');

const PASSWORD = 'Vacaciones2026!';
const LOGO = fs.readFileSync(path.join(__dirname, '../src/assets/jo_oficial.png'));

let server;
let token;

const upload = (body, type = 'image/png') =>
  server.inject({
    method: 'PUT',
    url: '/api/v1/companies/1/logo',
    headers: { authorization: `Bearer ${token}`, 'content-type': type },
    payload: body,
  });

const notice = {
  notice_id: 1,
  request_date: '2026-12-01',
  employee_number: '0001',
  employee_name: 'Juan Perez',
  department_name: 'Operaciones',
  reason_description: 'Vacaciones',
  absence_start_date: '2026-12-07',
  absence_end_date: '2026-12-10',
  days_taken: 4,
  hours_taken: 0,
};

before(async () => {
  await db.seed.run();
  server = await createServer();
  await server.initialize();
  const res = await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'sysadmin@grupo-jo.com', password: PASSWORD } });
  token = res.result.accessToken;
});

after(async () => {
  await server.stop();
  await db.destroy();
});

describe('Logotipo guardado en la base de datos', () => {
  it('la empresa trae la dirección pública de su logotipo', async () => {
    const res = await server.inject({ url: '/api/v1/companies/1', headers: { authorization: `Bearer ${token}` } });

    assert.match(res.result.logo, new RegExp(`^${config.app.publicUrl}/api/v1/companies/1/logo\\?v=\\d+$`));
    assert.equal(res.result.logo_data, undefined);
  });

  it('el Superusuario cambia el logotipo y el nuevo se sirve con caché larga', async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
    const saved = await upload(jpeg, 'image/jpeg');
    const served = await server.inject({ url: '/api/v1/companies/1/logo' });

    assert.equal(saved.statusCode, 200);
    assert.equal(served.headers['content-type'], 'image/jpeg');
    assert.match(served.headers['cache-control'], /max-age=31536000/);
    assert.deepEqual(served.rawPayload, jpeg);
    await upload(LOGO);
  });

  it('una empresa sin logotipo responde 404 y no trae dirección', async () => {
    const [{ company_id: id }] = await db('company').insert({ folio: 'SINLOGO', company_name: 'Sin Logo SA' }).returning('company_id');
    const served = await server.inject({ url: `/api/v1/companies/${id}/logo` });
    const company = await server.inject({ url: `/api/v1/companies/${id}`, headers: { authorization: `Bearer ${token}` } });
    await db('company').where('company_id', id).del();

    assert.equal(served.statusCode, 404);
    assert.equal(company.result.logo, null);
  });

  it('el PDF del aviso dibuja el logotipo de la empresa', async () => {
    const withLogo = await noticePdf.render({ notice, company: { company_name: 'Empresa', logo_data: LOGO }, balance: null });
    const withoutLogo = await noticePdf.render({ notice, company: { company_name: 'Empresa', logo_data: null }, balance: null });

    assert.ok(withLogo.includes('/Subtype /Image'));
    assert.ok(!withoutLogo.includes('/Subtype /Image'));
  });
});
