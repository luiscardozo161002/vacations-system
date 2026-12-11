process.env.MAX_FAILED_LOGINS_PER_IP = '5';
process.env.MAX_RESET_REQUESTS_PER_EMAIL = '2';
process.env.MAX_RESET_REQUESTS_PER_IP = '4';

require('./env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Jwt = require('@hapi/jwt');
const createServer = require('../src/server');
const db = require('../src/db');
const config = require('../src/config');
const password = require('../src/lib/password');
const csv = require('../src/lib/csv');
const RateLimiter = require('../src/lib/rate-limiter');

const PASSWORD = 'Vacaciones2026!';
const SUPERUSER = 'sysadmin@grupo-jo.com';
const SCOPED_USER = 'r.jimenez@jo.com.mx';
const EMPLOYEE = 'j.perez@jo.com.mx';
const OTHER_EMPLOYEE = 'j.navarro@jo.com.mx';
const SCOPED_BRANCH_ID = 1;
const SECRET_KEY = config.auth.jwtSecret;

let server;
let ipCounter = 0;
const tokens = {};

const nextIp = () => `10.20.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

const call = (method, url, { token, payload, ip = nextIp(), headers = {} } = {}) =>
  server.inject({
    method,
    url: url.startsWith('/') && !url.startsWith('/api') ? `/api/v1${url}` : url,
    payload,
    remoteAddress: ip,
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers },
  });

const login = (email, pass = PASSWORD, ip) => call('POST', '/auth/login', { payload: { email, password: pass }, ip });

const tokenFor = async (email) => (await login(email)).result.accessToken;

const denied = (res) => assert.ok([401, 403, 404].includes(res.statusCode), `se esperaba 401/403/404 y fue ${res.statusCode}`);

const resetUser = (email) =>
  db('users').where('email', email).update({ status: 'active', failed_login_attempts: 0, locked_until: null });

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

const payloadOf = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());

const claimsOf = (token) => {
  const claims = payloadOf(token);
  delete claims.iat;
  delete claims.exp;
  return claims;
};

before(async () => {
  await db.seed.run();
  server = await createServer();
  await server.initialize();
  tokens.superuser = await tokenFor(SUPERUSER);
  tokens.scoped = await tokenFor(SCOPED_USER);
  tokens.employee = await tokenFor(EMPLOYEE);
});

after(async () => {
  await db.seed.run();
  await server.stop();
  await db.destroy();
});

describe('Pentest: tokens falsificados', () => {
  it('rechaza un token con algoritmo "none"', async () => {
    const forged = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ ...payloadOf(tokens.superuser), exp: 9999999999 })}.`;

    assert.equal((await call('GET', '/employees', { token: forged })).statusCode, 401);
  });

  it('rechaza un token firmado con otra llave', async () => {
    const forged = Jwt.token.generate(claimsOf(tokens.superuser), { key: 'x'.repeat(48), algorithm: 'HS256' }, { ttlSec: 900 });

    assert.equal((await call('GET', '/employees', { token: forged })).statusCode, 401);
  });

  it('rechaza un token al que se le cambió el rol sin refirmarlo', async () => {
    const [header, , signature] = tokens.scoped.split('.');
    const payload = base64url({ ...payloadOf(tokens.scoped), role: config.roles.global, branch_ids: [1, 2, 3] });

    assert.equal((await call('GET', '/users', { token: `${header}.${payload}.${signature}` })).statusCode, 401);
  });

  it('rechaza un token vencido', async () => {
    const expired = Jwt.token.generate(
      claimsOf(tokens.superuser),
      { key: SECRET_KEY, algorithm: 'HS256' },
      { ttlSec: 60, now: Date.now() - 3600 * 1000 }
    );

    assert.equal((await call('GET', '/employees', { token: expired })).statusCode, 401);
  });

  it('rechaza un token bien firmado de un usuario que no existe', async () => {
    const ghost = Jwt.token.generate(
      { ...claimsOf(tokens.superuser), user_id: 999999 },
      { key: SECRET_KEY, algorithm: 'HS256' },
      { ttlSec: 900 }
    );

    assert.equal((await call('GET', '/employees', { token: ghost })).statusCode, 401);
  });

  it('rechaza cabeceras de autorización mal formadas', async () => {
    for (const authorization of ['Bearer', 'Bearer ', 'Basic YWRtaW46YWRtaW4=', 'Bearer a.b', `Bearer ${'A'.repeat(5000)}`]) {
      const res = await call('GET', '/employees', { headers: { authorization } });
      assert.equal(res.statusCode, 401, authorization.slice(0, 20));
    }
  });
});

describe('Pentest: fuerza bruta y enumeración', () => {
  it('limita las contraseñas probadas en paralelo contra una cuenta', async (t) => {
    await resetUser(OTHER_EMPLOYEE);
    const verify = t.mock.method(password, 'verify');

    const results = await Promise.all(
      Array.from({ length: 25 }, () => login(OTHER_EMPLOYEE, 'Incorrecta2026', nextIp()))
    );
    const row = await db('users').where('email', OTHER_EMPLOYEE).first();

    assert.ok(verify.mock.callCount() <= config.auth.maxFailedLoginAttempts, `se probaron ${verify.mock.callCount()} contraseñas`);
    assert.ok(results.filter((res) => res.result.error.code === 'INVALID_CREDENTIALS').length < config.auth.maxFailedLoginAttempts);
    assert.equal(row.status, 'locked');
    assert.equal(row.failed_login_attempts, config.auth.maxFailedLoginAttempts);

    const locked = await login(OTHER_EMPLOYEE, PASSWORD, nextIp());
    assert.equal(locked.statusCode, 423);
    assert.match(locked.result.error.message, /se bloqueó/);
    await resetUser(OTHER_EMPLOYEE);
  });

  it('bloquea la IP que acumula intentos fallidos, con un mensaje claro', async () => {
    const ip = nextIp();
    const results = [];
    for (let attempt = 0; attempt < 7; attempt += 1) results.push(await login('nadie@empresa.com', 'Incorrecta2026', ip));

    assert.deepEqual(results.slice(0, 5).map((res) => res.statusCode), [401, 401, 401, 401, 401]);
    assert.equal(results[5].statusCode, 429);
    assert.match(results[5].result.error.message, /Demasiados intentos fallidos/);
    assert.equal((await login(EMPLOYEE, PASSWORD, ip)).statusCode, 429);
    assert.equal((await login(EMPLOYEE, PASSWORD, nextIp())).statusCode, 200);
  });

  it('un inicio de sesión correcto no consume el cupo de la IP', async () => {
    const ip = nextIp();
    for (let attempt = 0; attempt < 8; attempt += 1) assert.equal((await login(EMPLOYEE, PASSWORD, ip)).statusCode, 200);
  });

  it('responde igual a un usuario inexistente que a una contraseña incorrecta', async (t) => {
    const verify = t.mock.method(password, 'verify');
    const unknown = await login('no.existe@empresa.com', 'Incorrecta2026', nextIp());
    const calls = verify.mock.callCount();
    const wrong = await login(EMPLOYEE, 'Incorrecta2026', nextIp());

    assert.equal(calls, 1);
    assert.equal(unknown.statusCode, wrong.statusCode);
    assert.deepEqual(unknown.result, wrong.result);
  });

  it('no revela que una cuenta está inactiva a quien no sabe su contraseña', async () => {
    await db('users').where('email', OTHER_EMPLOYEE).update({ status: 'inactive' });

    const wrong = await login(OTHER_EMPLOYEE, 'Incorrecta2026', nextIp());
    const right = await login(OTHER_EMPLOYEE, PASSWORD, nextIp());

    assert.equal(wrong.result.error.code, 'INVALID_CREDENTIALS');
    assert.equal(right.result.error.code, 'ACCOUNT_INACTIVE');
    await resetUser(OTHER_EMPLOYEE);
  });

  it('rechaza tipos y formas inesperadas en el inicio de sesión', async () => {
    const payloads = [
      { email: { $gt: '' }, password: 'x' },
      { email: SUPERUSER, password: ['a', 'b'] },
      { email: SUPERUSER, username: 'sysadmin', password: 'x' },
      { email: SUPERUSER, password: 'x'.repeat(100000) },
      { email: SUPERUSER, password: PASSWORD, admin: true },
      JSON.parse('{"email":"a@b.com","password":"x","__proto__":{"admin":true}}'),
    ];
    for (const payload of payloads) {
      const res = await call('POST', '/auth/login', { payload });
      assert.equal(res.statusCode, 400, JSON.stringify(payload).slice(0, 60));
      assert.ok(['VALIDATION_ERROR', 'INVALID_JSON'].includes(res.result.error.code));
    }
    assert.equal({}.admin, undefined);
  });

  it('rechaza cuerpos enormes o JSON inválido sin filtrar detalles', async () => {
    const huge = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: JSON.stringify({ email: SUPERUSER, password: 'x'.repeat(2 * 1024 * 1024) }),
      headers: { 'content-type': 'application/json' },
    });
    const broken = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: '{"email": ',
      headers: { 'content-type': 'application/json' },
    });

    assert.equal(huge.statusCode, 413);
    assert.equal(broken.statusCode, 400);
    assert.equal(broken.result.error.code, 'INVALID_JSON');
    assert.doesNotMatch(broken.payload, /SyntaxError|at .*\.js|node_modules/);
  });
});

describe('Pentest: recuperación de contraseña', () => {
  it('limita las solicitudes por correo y responde igual exista o no la cuenta', async () => {
    const email = 'limite.correo@empresa.com';
    const first = await call('POST', '/auth/password-reset/request', { payload: { email } });
    await call('POST', '/auth/password-reset/request', { payload: { email } });
    const third = await call('POST', '/auth/password-reset/request', { payload: { email } });
    const known = await call('POST', '/auth/password-reset/request', { payload: { email: EMPLOYEE } });

    assert.equal(first.statusCode, 200);
    assert.deepEqual(first.result, known.result);
    assert.equal(third.statusCode, 429);
    assert.match(third.result.error.message, /varios enlaces/);
  });

  it('limita las solicitudes por IP', async () => {
    const ip = nextIp();
    const statuses = [];
    for (let index = 0; index < 6; index += 1) {
      statuses.push((await call('POST', '/auth/password-reset/request', { payload: { email: `a${index}@empresa.com` }, ip })).statusCode);
    }

    assert.deepEqual(statuses, [200, 200, 200, 200, 429, 429]);
  });

  it('rechaza enlaces inventados sin dar pistas', async () => {
    for (const token of ['x', 'a'.repeat(64), '../../etc/passwd', "' OR '1'='1"]) {
      const res = await call('POST', '/auth/password-reset/confirm', { payload: { token, newPassword: 'Clave2026ok' } });
      assert.equal(res.statusCode, 401);
      assert.equal(res.result.error.code, 'INVALID_RESET_TOKEN');
    }
  });

  it('exige contraseñas con letras y números, con mensajes claros', async () => {
    const weak = {
      '12345678': /al menos una letra y un número/,
      abcdefgh: /al menos una letra y un número/,
      'Ab1': /al menos 8 caracteres/,
      [`Ab1${'x'.repeat(80)}`]: /máximo 72 caracteres/,
    };
    for (const [newPassword, message] of Object.entries(weak)) {
      const res = await call('POST', '/auth/me/password', { token: tokens.employee, payload: { currentPassword: PASSWORD, newPassword } });
      assert.equal(res.statusCode, 400, newPassword);
      assert.equal(res.result.error.code, 'VALIDATION_ERROR');
      assert.match(res.result.error.message, message);
    }
  });

  it('pide la contraseña actual para cambiar el correo', async () => {
    const email = 'nuevo.correo@jo.com.mx';
    const without = await call('PATCH', '/auth/me', { token: tokens.employee, payload: { email } });
    const wrong = await call('PATCH', '/auth/me', { token: tokens.employee, payload: { email, currentPassword: 'Incorrecta2026' } });
    const right = await call('PATCH', '/auth/me', { token: tokens.employee, payload: { email, currentPassword: PASSWORD } });
    await call('PATCH', '/auth/me', { token: tokens.employee, payload: { email: EMPLOYEE, currentPassword: PASSWORD } });

    assert.equal(without.statusCode, 400);
    assert.equal(without.result.error.code, 'CURRENT_PASSWORD_REQUIRED');
    assert.match(without.result.error.message, /contraseña actual/);
    assert.equal(wrong.result.error.code, 'INVALID_CURRENT_PASSWORD');
    assert.equal(right.statusCode, 200);
    assert.equal(right.result.email, email);
  });

  it('no deja cambiar el rol ni otros campos desde el perfil', async () => {
    for (const payload of [{ role_id: 1 }, { username: 'x1', status: 'active' }, { email: EMPLOYEE, employee_id: 2 }]) {
      const res = await call('PATCH', '/auth/me', { token: tokens.employee, payload });
      assert.equal(res.statusCode, 400, JSON.stringify(payload));
    }
  });
});

describe('Pentest: autorización y aislamiento de datos', () => {
  it('un empleado solo ve sus propios datos', async () => {
    const others = await db('employees').whereNot('employee_id', 1).limit(8).pluck('employee_id');
    const entitlements = await call('GET', '/vacation-entitlements', { token: tokens.employee });

    assert.equal((await call('GET', '/employees', { token: tokens.employee })).statusCode, 403);
    assert.ok(entitlements.result.data.every((row) => row.employee_id === 1));
    for (const id of others) denied(await call('GET', `/employees/${id}`, { token: tokens.employee }));
  });

  it('un empleado no puede administrar nada', async () => {
    const attempts = [
      ['POST', '/employees', { department_id: 1, employee_number: '9999', employee_name: 'Intruso', start_date: '2026-01-01' }],
      ['PATCH', '/employees/2', { employee_name: 'Cambiado' }],
      ['DELETE', '/employees/2'],
      ['GET', '/users'],
      ['POST', '/users', { role_id: 1, username: 'intruso', email: 'intruso@x.com' }],
      ['PATCH', '/users/1', { status: 'inactive' }],
      ['GET', '/auth-audit-log'],
      ['POST', '/role-permissions', { role_id: 3, permission_id: 1 }],
      ['PATCH', '/companies/1', { company_name: 'X' }],
      ['POST', '/vacation-entitlements/generate', {}],
      ['GET', '/employees/export'],
    ];
    for (const [method, url, payload] of attempts) {
      const res = await call(method, url, { token: tokens.employee, payload });
      assert.equal(res.statusCode, 403, `${method} ${url}`);
    }
  });

  it('un usuario de RH no ve ni modifica otras sedes', async () => {
    const outside = await db('employees as e')
      .join('departments as d', 'd.department_id', 'e.department_id')
      .whereNot('d.branch_id', SCOPED_BRANCH_ID)
      .select('e.employee_id', 'e.employee_name');
    assert.ok(outside.length > 0, 'la base de pruebas debe tener empleados de otras sedes');

    const list = await call('GET', '/employees?pageSize=100', { token: tokens.scoped });
    const listed = new Set(list.result.data.map((employee) => employee.employee_id));
    for (const { employee_id: id } of outside) {
      assert.equal(listed.has(id), false);
      denied(await call('GET', `/employees/${id}`, { token: tokens.scoped }));
      denied(await call('PATCH', `/employees/${id}`, { token: tokens.scoped, payload: { employee_name: 'Cambiado' } }));
      denied(await call('DELETE', `/employees/${id}`, { token: tokens.scoped }));
    }

    const exported = (await call('GET', '/employees/export', { token: tokens.scoped })).payload;
    for (const { employee_name: name } of outside) assert.equal(exported.includes(name), false, name);
  });

  it('un usuario de RH no ve avisos ni saldos de otras sedes', async () => {
    const notices = await db('notices as n')
      .join('employees as e', 'e.employee_id', 'n.employee_id')
      .join('departments as d', 'd.department_id', 'e.department_id')
      .whereNot('d.branch_id', SCOPED_BRANCH_ID)
      .select('n.notice_id', 'n.employee_id');
    const entitlements = await db('vacation_entitlements as v')
      .join('employees as e', 'e.employee_id', 'v.employee_id')
      .join('departments as d', 'd.department_id', 'e.department_id')
      .whereNot('d.branch_id', SCOPED_BRANCH_ID)
      .select('v.entitlement_id');

    for (const { notice_id: id } of notices) {
      denied(await call('GET', `/notices/${id}`, { token: tokens.scoped }));
      denied(await call('GET', `/notices/${id}/pdf`, { token: tokens.scoped }));
      denied(await call('POST', `/notices/${id}/approve`, { token: tokens.scoped }));
    }
    for (const { entitlement_id: id } of entitlements) {
      denied(await call('GET', `/vacation-entitlements/${id}`, { token: tokens.scoped }));
      denied(await call('PATCH', `/vacation-entitlements/${id}`, { token: tokens.scoped, payload: { total_days: 99 } }));
    }
    const [reason] = await db('reasons').limit(1).pluck('reason_id');
    const [outsideEmployee] = await db('employees as e')
      .join('departments as d', 'd.department_id', 'e.department_id')
      .whereNot('d.branch_id', SCOPED_BRANCH_ID)
      .limit(1)
      .pluck('e.employee_id');
    const created = await call('POST', '/notices', {
      token: tokens.scoped,
      payload: { employee_id: outsideEmployee, reason_id: reason, absence_start_date: '2027-06-01', absence_end_date: '2027-06-01' },
    });
    assert.equal(created.statusCode, 422);
    assert.equal(created.result.error.code, 'INVALID_EMPLOYEE');
  });

  it('un usuario de RH no puede crear cuentas ni cambiar permisos', async () => {
    for (const [method, url, payload] of [
      ['POST', '/users', { role_id: 1, username: 'otro', email: 'otro@x.com' }],
      ['PUT', '/users/1/branches', { branch_ids: [1] }],
      ['PATCH', '/users/2', { role_id: 1 }],
      ['POST', '/role-permissions', { role_id: 2, permission_id: 1 }],
      ['GET', '/auth-audit-log'],
    ]) {
      assert.equal((await call(method, url, { token: tokens.scoped, payload })).statusCode, 403, `${method} ${url}`);
    }
  });

  it('un empleado no puede aprobarse ni leer los avisos de otros', async () => {
    const notices = await call('GET', '/notices', { token: tokens.employee });
    assert.ok(notices.result.data.every((notice) => notice.employee_id === 1));

    const others = await db('notices').whereNot('employee_id', 1).limit(5).pluck('notice_id');
    for (const id of others) {
      denied(await call('GET', `/notices/${id}`, { token: tokens.employee }));
      assert.equal((await call('POST', `/notices/${id}/approve`, { token: tokens.employee })).statusCode, 403);
    }
  });
});

describe('Pentest: inyección y entradas hostiles', () => {
  const endpoints = ['/employees', '/notices', '/users', '/companies', '/departments', '/vacation-entitlements', '/auth-audit-log', '/reasons'];
  const hostile = [
    "search=' OR 1=1--",
    "search=%27%3B%20DROP%20TABLE%20users%3B--",
    'sort=(select pg_sleep(3))',
    'sort=password_hash',
    'sort=-password_hash',
    'sort=employee_name;select pg_sleep(3)',
    'page=-1',
    'page=abc',
    'pageSize=999999',
    'search[]=a&search[]=b',
    'status[$ne]=active',
    `search=${'A'.repeat(5000)}`,
    'search=%00',
    'employee_id=1%20OR%201=1',
  ];

  it('ninguna consulta hostil provoca un error 500 ni se ejecuta como SQL', async () => {
    for (const endpoint of endpoints) {
      for (const query of hostile) {
        const started = Date.now();
        const res = await call('GET', `${endpoint}?${query}`, { token: tokens.superuser });

        assert.notEqual(res.statusCode, 500, `${endpoint}?${query.slice(0, 40)}`);
        assert.ok(Date.now() - started < 2500, `${endpoint}?${query.slice(0, 40)} tardó demasiado`);
        assert.doesNotMatch(res.payload, /\$(2[aby]|argon2\w*)\$|syntax error|relation "|knex|objection/i, `${endpoint}?${query.slice(0, 40)}`);
      }
    }
    assert.equal(await db('users').count('* as n').first().then((row) => Number(row.n)) > 0, true);
  });

  it('los bytes nulos se rechazan con un mensaje claro en la consulta, el cuerpo y la ruta', async () => {
    const attempts = [
      call('GET', '/employees?search=%00', { token: tokens.superuser }),
      call('GET', '/employees/%00', { token: tokens.superuser }),
      call('POST', '/auth/login', { payload: { email: 'a@b.com', password: 'x\u0000y' } }),
      call('PATCH', '/companies/1', { token: tokens.superuser, payload: { company_name: 'Empresa\u0000' } }),
    ];
    for (const res of await Promise.all(attempts)) {
      assert.equal(res.statusCode, 400);
      assert.match(res.result.error.message, /caracteres no permitidos|no es válido|inválido/i);
    }
  });

  it('los identificadores inválidos dan un error claro y sin detalles internos', async () => {
    for (const url of ['/employees/abc', '/employees/-1', '/employees/1;select', '/notices/99999999999999999999', '/users/%00']) {
      const res = await call('GET', url, { token: tokens.superuser });
      assert.ok([400, 404].includes(res.statusCode), url);
      assert.deepEqual(Object.keys(res.result), ['error']);
      assert.doesNotMatch(res.payload, /SELECT|select|stack|node_modules|\.js:/);
    }
  });

  it('el HTML y las fórmulas guardados no se ejecutan en los exportes', () => {
    const [row] = csv.write([['=HYPERLINK("http://evil.test","x")', '+cmd|calc', '-2+3', '@SUM(1)', 'normal', 5, '\tTAB']]).replace(config.csv.bom, '').split('\r\n');

    assert.equal(row, `"'=HYPERLINK(""http://evil.test"",""x"")","'+cmd|calc","'-2+3","'@SUM(1)","normal","5","'\tTAB"`);
  });
});

describe('Pentest: logotipo de las empresas', () => {
  const png = fs.readFileSync(path.join(__dirname, '../src/assets/jo_oficial.png'));
  const upload = (token, body, type = 'image/png') =>
    call('PUT', '/companies/1/logo', { token, payload: body, headers: { 'content-type': type } });

  it('solo el Superusuario sube el logotipo', async () => {
    assert.equal((await upload(tokens.scoped, png)).statusCode, 403);
    assert.equal((await upload(tokens.employee, png)).statusCode, 403);
    assert.equal((await upload(undefined, png)).statusCode, 401);
    assert.equal((await upload(tokens.superuser, png)).statusCode, 200);
  });

  it('rechaza lo que no es una imagen PNG o JPG aunque diga serlo', async () => {
    const html = await upload(tokens.superuser, Buffer.from('<script>alert(1)</script>'));
    const svg = await upload(tokens.superuser, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml');

    assert.equal(html.statusCode, 422);
    assert.equal(svg.statusCode, 415);
  });

  it('rechaza imágenes más grandes del límite', async () => {
    const huge = Buffer.concat([png.subarray(0, 8), Buffer.alloc(config.company.logoMaxBytes + 1)]);

    assert.equal((await upload(tokens.superuser, huge)).statusCode, 413);
  });

  it('el logotipo se muestra sin sesión y no se puede ejecutar como página', async () => {
    const res = await call('GET', '/companies/1/logo');

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-type'], 'image/png');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.match(res.headers['content-security-policy'], /default-src 'none'/);
    assert.deepEqual(res.rawPayload, png);
  });

  it('no acepta una dirección de internet como logotipo de la empresa', async () => {
    const res = await call('POST', '/companies', {
      token: tokens.superuser,
      payload: { folio: 'SSRF1', company_name: 'Empresa de prueba', logo: 'http://169.254.169.254/latest/meta-data/' },
    });

    assert.equal(res.statusCode, 400);
  });
});
describe('Pentest: cabeceras, CORS y documentación', () => {
  it('todas las respuestas de la API llevan cabeceras de seguridad, también los errores', async () => {
    for (const res of [await call('GET', '/employees', { token: tokens.superuser }), await call('GET', '/employees'), await call('GET', '/no-existe')]) {
      assert.match(res.headers['content-security-policy'], /default-src 'none'/);
      assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
      assert.equal(res.headers['x-frame-options'], 'DENY');
      assert.equal(res.headers['referrer-policy'], 'no-referrer');
      assert.match(res.headers['strict-transport-security'], /max-age=31536000/);
    }
  });

  it('solo los orígenes configurados pueden leer las respuestas', async () => {
    const [allowedOrigin] = config.cors.origins;
    const allowed = await call('GET', '/health', { headers: { origin: allowedOrigin } });
    const evil = await call('GET', '/health', { headers: { origin: 'https://evil.example.com' } });
    const preflight = await call('OPTIONS', '/employees', {
      headers: { origin: 'https://evil.example.com', 'access-control-request-method': 'GET' },
    });

    assert.equal(allowed.headers['access-control-allow-origin'], allowedOrigin);
    assert.equal(evil.headers['access-control-allow-origin'], undefined);
    assert.equal(preflight.headers['access-control-allow-origin'], undefined);
  });

  it('la documentación y el esquema no se publican cuando se desactivan', async () => {
    config.app.docsEnabled = false;
    const closed = await createServer();
    await closed.initialize();
    config.app.docsEnabled = true;

    for (const url of ['/documentation', '/swagger.json']) {
      assert.equal((await closed.inject({ url })).statusCode, 404, url);
    }
    await closed.stop();
  });

  it('el encabezado X-Forwarded-For solo cuenta si viene de un proxy de confianza', async () => {
    await call('POST', '/auth/login', {
      payload: { email: 'spoof@empresa.com', password: 'Incorrecta2026' },
      ip: '10.99.0.1',
      headers: { 'x-forwarded-for': '1.2.3.4' },
    });
    const event = await db('auth_audit_log').where('event_type', 'LOGIN_FAILED').orderBy('log_id', 'desc').first();

    assert.equal(event.ip_address, '10.99.0.1');
  });
});

describe('Pentest: límite de peticiones compartido', () => {
  it('cuenta entre instancias, se reinicia con la ventana y permite devolver un intento', async () => {
    const options = { name: `prueba:${Date.now()}`, max: 2, windowMs: 1000 };
    const first = new RateLimiter(options);
    const second = new RateLimiter(options);

    assert.equal(await first.take('a'), true);
    assert.equal(await second.take('a'), true);

    await second.refund('a');
    assert.equal(await first.take('a'), true);
    assert.equal(await second.take('a'), false);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    assert.equal(await second.take('a'), true);
    assert.equal(await first.take('otra'), true);
  });

  it('es atómico bajo carga concurrente', async () => {
    const limiter = new RateLimiter({ name: `carga:${Date.now()}`, max: 10, windowMs: 60000 });
    const results = await Promise.all(Array.from({ length: 50 }, () => limiter.take('ip')));

    assert.equal(results.filter(Boolean).length, 10);
  });
});

describe('Cookies de sesión', () => {
  const ORIGIN = config.cors.origins[0];
  const browser = { origin: ORIGIN };

  const cookiesOf = (res) =>
    Object.fromEntries(
      [res.headers['set-cookie']].flat().filter(Boolean).map((line) => [line.split('=')[0], line])
    );
  const cookieHeader = (res) =>
    [res.headers['set-cookie']].flat().filter(Boolean).map((line) => line.split(';')[0]).join('; ');

  const browserLogin = (remember) =>
    call('POST', '/auth/login', { payload: { email: EMPLOYEE, password: PASSWORD, remember }, headers: browser });

  it('el inicio de sesión desde el navegador guarda los tokens en cookies httpOnly y no en el cuerpo', async () => {
    const res = await browserLogin(true);
    const cookies = cookiesOf(res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.accessToken, undefined);
    assert.equal(res.result.refreshToken, undefined);
    assert.equal(res.result.user.email, EMPLOYEE);
    assert.match(cookies.vm_access, /HttpOnly/i);
    assert.match(cookies.vm_access, /SameSite=Lax/i);
    assert.match(cookies.vm_access, /Path=\/api\/v1(;|$)/);
    assert.match(cookies.vm_refresh, /HttpOnly/i);
    assert.match(cookies.vm_refresh, /Path=\/api\/v1\/auth/);
    assert.match(cookies.vm_refresh, /Max-Age=/i);
  });

  it('sin "recordarme" las cookies de sesión mueren al cerrar el navegador', async () => {
    const cookies = cookiesOf(await browserLogin(false));

    assert.doesNotMatch(cookies.vm_refresh, /Max-Age=|Expires=/i);
    assert.doesNotMatch(cookies.vm_access, /Max-Age=|Expires=/i);
  });

  it('con "recordarme" las dos cookies sobreviven al cierre del navegador', async () => {
    const cookies = cookiesOf(await browserLogin(true));

    assert.match(cookies.vm_refresh, /Max-Age=/i);
    assert.match(cookies.vm_access, /Max-Age=/i);
  });

  it('los clientes sin navegador siguen recibiendo los tokens en el cuerpo', async () => {
    const res = await login(EMPLOYEE);

    assert.ok(res.result.accessToken);
    assert.ok(res.result.refreshToken);
  });

  it('la cookie autentica las consultas', async () => {
    const cookie = cookieHeader(await browserLogin(true));
    const me = await call('GET', '/auth/me', { headers: { cookie } });

    assert.equal(me.statusCode, 200);
    assert.equal(me.result.email, EMPLOYEE);
  });

  it('rechaza cambios hechos con la cookie desde un sitio no autorizado', async () => {
    const cookie = cookieHeader(await browserLogin(true));

    for (const headers of [{ cookie }, { cookie, origin: 'https://evil.example.com' }]) {
      const res = await call('PATCH', '/auth/me', { headers, payload: { username: 'hackeado' } });
      assert.equal(res.statusCode, 403);
      assert.match(res.result.error.message, /sitio autorizado/);
    }
    assert.equal((await call('POST', '/auth/logout', { headers: { cookie, origin: 'https://evil.example.com' } })).statusCode, 403);
    assert.equal((await call('GET', '/auth/me', { headers: { cookie, origin: 'https://evil.example.com' } })).statusCode, 200);
  });

  it('renueva la sesión con la cookie y rota la renovación', async () => {
    const first = await browserLogin(true);
    const renewed = await call('POST', '/auth/refresh', { headers: { ...browser, cookie: cookieHeader(first) } });
    const replay = await call('POST', '/auth/refresh', { headers: { ...browser, cookie: cookieHeader(first) } });

    assert.equal(renewed.statusCode, 200);
    assert.equal(renewed.result.accessToken, undefined);
    assert.ok(cookiesOf(renewed).vm_refresh);
    assert.equal(replay.statusCode, 401);
    assert.equal(replay.result.error.code, 'INVALID_REFRESH_TOKEN');
  });

  it('la renovación sin cookie da un error claro', async () => {
    const res = await call('POST', '/auth/refresh', { headers: browser });

    assert.equal(res.statusCode, 401);
    assert.equal(res.result.error.code, 'INVALID_REFRESH_TOKEN');
  });

  it('cerrar sesión borra las cookies y revoca la renovación', async () => {
    const first = await browserLogin(true);
    const cookie = cookieHeader(first);
    const out = await call('POST', '/auth/logout', { headers: { ...browser, cookie } });
    const cleared = cookiesOf(out);

    assert.equal(out.statusCode, 204);
    assert.match(cleared.vm_access, /Max-Age=0|Expires=Thu, 01 Jan 1970/i);
    assert.match(cleared.vm_refresh, /Max-Age=0|Expires=Thu, 01 Jan 1970/i);
    assert.equal((await call('POST', '/auth/refresh', { headers: { ...browser, cookie } })).statusCode, 401);
  });

  it('cambiar la contraseña entrega cookies nuevas y mantiene la sesión', async () => {
    const cookie = cookieHeader(await browserLogin(false));
    const changed = await call('POST', '/auth/me/password', {
      headers: { ...browser, cookie },
      payload: { currentPassword: PASSWORD, newPassword: 'Cambiada2026ok' },
    });
    const fresh = cookieHeader(changed);

    assert.equal(changed.statusCode, 200);
    assert.doesNotMatch(cookiesOf(changed).vm_refresh, /Max-Age=/i);
    assert.equal((await call('GET', '/auth/me', { headers: { cookie: fresh } })).statusCode, 200);
    assert.equal((await call('GET', '/auth/me', { headers: { cookie } })).statusCode, 401);
    await call('POST', '/auth/me/password', {
      headers: { ...browser, cookie: fresh },
      payload: { currentPassword: 'Cambiada2026ok', newPassword: PASSWORD },
    });
  });

  it('las cookies robadas no sirven tras desactivar la cuenta', async () => {
    const cookie = cookieHeader(
      await call('POST', '/auth/login', { payload: { email: OTHER_EMPLOYEE, password: PASSWORD }, headers: browser })
    );
    await call('PATCH', '/users/3', { token: tokens.superuser, payload: { status: 'inactive' } });

    assert.equal((await call('GET', '/auth/me', { headers: { cookie } })).statusCode, 401);
    await resetUser(OTHER_EMPLOYEE);
  });

  it('el navegador puede mandar cookies desde el origen autorizado', async () => {
    const res = await call('OPTIONS', '/auth/me', {
      headers: { origin: ORIGIN, 'access-control-request-method': 'GET' },
    });

    assert.equal(res.headers['access-control-allow-credentials'], 'true');
    assert.equal(res.headers['access-control-allow-origin'], ORIGIN);
  });
});

describe('Pentest: revocación inmediata de accesos', () => {
  it('un token deja de servir cuando la cuenta se desactiva', async () => {
    const token = await tokenFor(OTHER_EMPLOYEE);
    assert.equal((await call('GET', '/auth/me', { token })).statusCode, 200);

    await call('PATCH', '/users/3', { token: tokens.superuser, payload: { status: 'inactive' } });

    assert.equal((await call('GET', '/auth/me', { token })).statusCode, 401);
    await resetUser(OTHER_EMPLOYEE);
  });

  it('un token deja de servir cuando el usuario cambia su contraseña, pero el nuevo sí', async () => {
    const old = await tokenFor(EMPLOYEE);
    const changed = await call('POST', '/auth/me/password', {
      token: old,
      payload: { currentPassword: PASSWORD, newPassword: 'Cambiada2026ok' },
    });

    assert.equal(changed.statusCode, 200);
    assert.equal((await call('GET', '/auth/me', { token: old })).statusCode, 401);
    assert.equal((await call('GET', '/auth/me', { token: changed.result.accessToken })).statusCode, 200);
  });

  it('un token deja de servir cuando se cambian las sedes del usuario', async () => {
    const token = await tokenFor(SCOPED_USER);
    await call('PUT', '/users/2/branches', { token: tokens.superuser, payload: { branch_ids: [SCOPED_BRANCH_ID] } });

    assert.equal((await call('GET', '/auth/me', { token })).statusCode, 401);
  });

  it('la sesión renovada refleja los permisos nuevos', async () => {
    const session = (await login(SCOPED_USER)).result;
    const renewed = await call('POST', '/auth/refresh', { payload: { refreshToken: session.refreshToken } });

    assert.equal(renewed.statusCode, 200);
    assert.equal((await call('GET', '/auth/me', { token: renewed.result.accessToken })).statusCode, 200);
    assert.equal((await call('POST', '/auth/refresh', { payload: { refreshToken: session.refreshToken } })).statusCode, 401);
  });
});
