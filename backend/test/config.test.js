const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const dotenv = require('dotenv');

const configPath = require.resolve('../src/config');

const PRODUCTION = {
  NODE_ENV: 'production',
  JWT_SECRET: 'x'.repeat(32),
  DB_PASSWORD: 'una-clave-larga',
  FRONTEND_URL: 'https://app.ejemplo.com',
  PUBLIC_API_URL: 'https://api.ejemplo.com',
  CORS_ORIGINS: 'https://app.ejemplo.com',
  MAIL_DRIVER: 'resend',
  RESEND_API_KEY: 're_x',
};

const configFor = (overrides = {}) => {
  const originalEnv = process.env;
  const loadDotenv = mock.method(dotenv, 'config', () => ({}));
  process.env = { DB_NAME: 'vacations_test', DB_USER: 'postgres', JWT_SECRET: 'change-me', ...overrides };

  try {
    return require(configPath);
  } finally {
    delete require.cache[configPath];
    process.env = originalEnv;
    loadDotenv.mock.restore();
  }
};

describe('Config', () => {
  it('uses development defaults when optional variables are missing', () => {
    const config = configFor();

    assert.equal(config.env, 'development');
    assert.equal(config.server.port, 3000);
    assert.equal(config.auth.accessTokenTtlSeconds, 900);
    assert.equal(config.auth.maxFailedLoginsPerIp, 20);
    assert.deepEqual(config.cors.origins, ['http://localhost:5173']);
    assert.deepEqual(config.proxy.trusted, []);
  });

  it('converts the values to numbers and lists', () => {
    const config = configFor({
      PORT: '3001',
      ACCESS_TOKEN_TTL_MINUTES: '2',
      CORS_ORIGINS: 'http://localhost:5173, http://localhost:5174',
      TRUSTED_PROXIES: ' 127.0.0.2, ,',
    });

    assert.equal(config.server.port, 3001);
    assert.equal(config.auth.accessTokenTtlSeconds, 120);
    assert.deepEqual(config.cors.origins, ['http://localhost:5173', 'http://localhost:5174']);
    assert.deepEqual(config.proxy.trusted, ['127.0.0.2']);
  });

  it('accepts proxy ranges and rejects values that are not addresses', () => {
    assert.deepEqual(configFor({ TRUSTED_PROXIES: '127.0.0.2, 100.64.0.0/10, fd12::/16' }).proxy.trusted, [
      '127.0.0.2',
      '100.64.0.0/10',
      'fd12::/16',
    ]);
    assert.throws(() => configFor({ TRUSTED_PROXIES: '127.0.0.2, proxy.local' }), /TRUSTED_PROXIES/);
  });

  it('has no seed accounts unless they are given', () => {
    const empty = configFor().seed;

    assert.equal(empty.password, undefined);
    assert.deepEqual(empty.superuser, { username: undefined, email: undefined });
    assert.equal(empty.employeesFile, 'src/db/seed-data/jo-employees.json');
    assert.equal(empty.noticesFile, 'src/db/seed-data/jo-notices.json');

    const given = configFor({
      SEED_PASSWORD: ' Demo2026! ',
      SEED_SUPERUSER_USERNAME: 'root',
      SEED_SUPERUSER_EMAIL: 'root@ejemplo.com',
      SEED_USER_USERNAME: 'ana',
      SEED_USER_EMAIL: 'ana@ejemplo.com',
      SEED_EMPLOYEES_FILE: 'datos/otros.json',
      SEED_NOTICES_FILE: 'datos/avisos.json',
    }).seed;
    assert.equal(given.password, 'Demo2026!');
    assert.deepEqual(given.superuser, { username: 'root', email: 'root@ejemplo.com' });
    assert.deepEqual(given.user, { username: 'ana', email: 'ana@ejemplo.com' });
    assert.equal(given.employeesFile, 'datos/otros.json');
    assert.equal(given.noticesFile, 'datos/avisos.json');
    assert.equal(configFor({ SEED_PASSWORD: '' }).seed.password, undefined);
  });

  it('keeps the current behavior when the new business settings are not set', () => {
    const config = configFor();

    assert.equal(config.roles.employee, 'EMPLOYEE');
    assert.deepEqual(config.employee, { numberLength: 4, minAge: 15, maxAge: 100 });
    assert.equal(config.work.defaultCheckInHour, 7);
    assert.equal(config.work.defaultWorkingWeekdays, 6);
    assert.equal(config.dashboard.monthsBack, 6);
    assert.equal(config.pagination.employeesPageSize, 10);
    assert.equal(config.pagination.rolePermissionsPageSize, 50);
    assert.equal(config.pagination.rolePermissionsMaxPageSize, 200);
    assert.equal(config.app.name, 'Sistema de Vacaciones');
    assert.equal(config.app.docsTitle, 'API Documentation System Vacation Management');
    assert.equal(config.mail.resetPath, '/restablecer-contrasena');
    assert.equal(config.mail.resendApiUrl, 'https://api.resend.com/emails');
    assert.deepEqual(config.mail.brand, { name: 'Sistema de Vacaciones', color: '#0f3556', accent: '#2563eb', badge: 'SV' });
  });

  it('reads the new business settings from the environment', () => {
    const config = configFor({
      ROLE_EMPLOYEE: 'STAFF',
      EMPLOYEE_NUMBER_LENGTH: '6',
      EMPLOYEE_MIN_AGE: '18',
      EMPLOYEE_MAX_AGE: '70',
      DEFAULT_CHECK_IN_HOUR: '8',
      DEFAULT_WORKING_WEEKDAYS: '5',
      DASHBOARD_MONTHS_BACK: '12',
      PAGE_SIZE_EMPLOYEES: '25',
      PAGE_SIZE_ROLE_PERMISSIONS: '30',
      PAGE_SIZE_ROLE_PERMISSIONS_MAX: '300',
      APP_NAME: 'Portal RH',
      API_DOCS_TITLE: 'Documentación',
      PASSWORD_RESET_PATH: '/nueva-clave',
      RESEND_API_URL: 'https://mail.ejemplo.com/send',
      MAIL_BRAND_COLOR: '#112233',
      MAIL_ACCENT_COLOR: '#445566',
      MAIL_BADGE_TEXT: 'RH',
    });

    assert.equal(config.roles.employee, 'STAFF');
    assert.deepEqual(config.employee, { numberLength: 6, minAge: 18, maxAge: 70 });
    assert.equal(config.work.defaultCheckInHour, 8);
    assert.equal(config.work.defaultWorkingWeekdays, 5);
    assert.equal(config.dashboard.monthsBack, 12);
    assert.equal(config.pagination.employeesPageSize, 25);
    assert.equal(config.pagination.rolePermissionsPageSize, 30);
    assert.equal(config.pagination.rolePermissionsMaxPageSize, 300);
    assert.equal(config.app.name, 'Portal RH');
    assert.equal(config.mail.resetPath, '/nueva-clave');
    assert.equal(config.mail.resendApiUrl, 'https://mail.ejemplo.com/send');
    assert.deepEqual(config.mail.brand, { name: 'Portal RH', color: '#112233', accent: '#445566', badge: 'RH' });
  });

  it('picks the log level from LOG_LEVEL or from the environment', () => {
    assert.equal(configFor().log.level, 'debug');
    assert.equal(configFor(PRODUCTION).log.level, 'info');
    assert.equal(configFor({ NODE_ENV: 'test' }).log.level, 'silent');
    assert.equal(configFor({ ...PRODUCTION, LOG_LEVEL: 'warn' }).log.level, 'warn');
    assert.equal(configFor({ LOG_LEVEL: '' }).log.level, 'debug');
  });

  it('rejects an invalid color, hour, log level or seed email', () => {
    assert.throws(() => configFor({ MAIL_BRAND_COLOR: 'red' }), /MAIL_BRAND_COLOR/);
    assert.throws(() => configFor({ DEFAULT_CHECK_IN_HOUR: '24' }), /DEFAULT_CHECK_IN_HOUR/);
    assert.throws(() => configFor({ DEFAULT_WORKING_WEEKDAYS: '8' }), /DEFAULT_WORKING_WEEKDAYS/);
    assert.throws(() => configFor({ LOG_LEVEL: 'loud' }), /LOG_LEVEL/);
    assert.throws(() => configFor({ SEED_USER_EMAIL: 'no-es-correo' }), /SEED_USER_EMAIL/);
  });

  it('keeps the log mail driver by default and asks for the Resend key when it is used', () => {
    assert.equal(configFor().mail.driver, 'log');
    assert.throws(() => configFor({ MAIL_DRIVER: 'resend' }), /RESEND_API_KEY/);
    assert.equal(configFor({ MAIL_DRIVER: 'resend', RESEND_API_KEY: 're_x' }).mail.resendApiKey, 're_x');
  });

  it('treats the empty Resend key and docs flag of .env.example as not set', () => {
    const config = configFor({ RESEND_API_KEY: '', API_DOCS_ENABLED: '' });

    assert.equal(config.mail.resendApiKey, undefined);
    assert.equal(config.app.docsEnabled, true);
    assert.equal(configFor({ ...PRODUCTION, API_DOCS_ENABLED: '' }).app.docsEnabled, false);
    assert.throws(() => configFor({ MAIL_DRIVER: 'resend', RESEND_API_KEY: '' }), /RESEND_API_KEY/);
  });

  it('defaults the audit and balance settings and never trusts a proxy', () => {
    const config = configFor();

    assert.deepEqual(config.audit.secretFields, [
      'password',
      'currentPassword',
      'newPassword',
      'token',
      'refreshToken',
      'temporaryPassword',
    ]);
    assert.equal(config.audit.maxUserAgentLength, 255);
    assert.equal(config.audit.maxRequestIdLength, 64);
    assert.equal(config.balance.epsilon, 0.000001);
    assert.deepEqual(config.proxy.trusted, []);
    assert.equal(config.proxy.ipv4Mapped, '::ffff:');
  });

  it('reads the audit and balance settings from the environment', () => {
    const config = configFor({
      SECRET_FIELDS: 'token, pin',
      MAX_USER_AGENT_LENGTH: '100',
      MAX_REQUEST_ID_LENGTH: '32',
      EPSILON: '0.001',
      TRUSTED_PROXIES: '',
    });

    assert.deepEqual(config.audit.secretFields, ['token', 'pin']);
    assert.equal(config.audit.maxUserAgentLength, 100);
    assert.equal(config.audit.maxRequestIdLength, 32);
    assert.equal(config.balance.epsilon, 0.001);
    assert.deepEqual(config.proxy.trusted, []);
  });

  it('defaults the roles, security, work and holiday settings', () => {
    const config = configFor();

    assert.deepEqual(config.roles, { global: 'SUPERUSER', scoped: 'USER', employee: 'EMPLOYEE' });
    assert.deepEqual(config.security, { saltRounds: 10, tokenBytes: 32 });
    assert.equal(config.temporaryPassword.length, 10);
    assert.equal(config.temporaryPassword.validMonths, 1);
    assert.deepEqual(config.work, { defaultDailyHours: 8, defaultCheckInHour: 7, defaultWorkingWeekdays: 6, reminderDays: 30 });
    assert.deepEqual(config.holidays, { firstTransferYear: 2024, transferEveryYears: 6 });
    assert.equal(config.time.dayMs, 24 * 60 * 60 * 1000);
    assert.equal(config.csv.bom, '﻿');
    assert.equal(config.errors.invalidJsonMessage, 'Invalid request payload JSON format');
  });

  it('reads the roles, security, work and holiday settings from the environment', () => {
    const config = configFor({
      ROLE_GLOBAL: 'ROOT',
      PASSWORD_SALT_ROUNDS: '4',
      TEMP_PASSWORD_ALPHABET: 'ab12',
      DEFAULT_DAILY_HOURS: '7.5',
      CSV_INCLUDE_BOM: 'false',
    });

    assert.equal(config.roles.global, 'ROOT');
    assert.equal(config.security.saltRounds, 4);
    assert.equal(config.temporaryPassword.alphabet, 'ab12');
    assert.equal(config.work.defaultDailyHours, 7.5);
    assert.equal(config.csv.bom, '');
  });

  it('defaults the pagination, password, dashboard and PDF settings', () => {
    const config = configFor();

    assert.deepEqual(config.pagination, {
      defaultPageSize: 20,
      maxPageSize: 100,
      employeesPageSize: 10,
      rolePermissionsPageSize: 50,
      rolePermissionsMaxPageSize: 200,
    });
    assert.deepEqual(config.passwordPolicy, { minLength: 8, maxLength: 72 });
    assert.equal(config.calendar.maxRangeDays, 62);
    assert.deepEqual(config.dashboard, { upcomingDays: 30, monthsBack: 6, listLimit: 4, myListLimit: 5 });
    assert.deepEqual(config.notifications, { listLimit: 20, pendingLimit: 10 });
    assert.equal(config.timeZone, 'America/Mexico_City');
    assert.equal(config.pdf.managerName, 'RECURSOS HUMANOS');
    assert.equal(config.company.logoMaxBytes, 1048576);
    assert.equal(config.app.publicUrl, 'http://localhost:3000');
  });

  it('reads the pagination, password and PDF settings from the environment', () => {
    const config = configFor({
      PAGE_SIZE_DEFAULT: '10',
      PAGE_SIZE_MAX: '50',
      PASSWORD_MIN_LENGTH: '12',
      TIME_ZONE: 'UTC',
      PDF_MANAGER_NAME: 'PEOPLE',
      PDF_DEFAULT_PHONE: 'TEL. 000',
    });

    assert.deepEqual(config.pagination, {
      defaultPageSize: 10,
      maxPageSize: 50,
      employeesPageSize: 10,
      rolePermissionsPageSize: 50,
      rolePermissionsMaxPageSize: 200,
    });
    assert.equal(config.passwordPolicy.minLength, 12);
    assert.equal(config.timeZone, 'UTC');
    assert.equal(config.pdf.managerName, 'PEOPLE');
    assert.equal(config.pdf.defaultPhone, 'TEL. 000');
  });

  it('rejects an unknown time zone and a zero limit', () => {
    assert.throws(() => configFor({ TIME_ZONE: 'Mars/Olympus' }), /TIME_ZONE/);
    assert.throws(() => configFor({ CALENDAR_MAX_RANGE_DAYS: '0' }), /CALENDAR_MAX_RANGE_DAYS/);
  });

  it('rejects an invalid roles, security or work setting', () => {
    assert.throws(() => configFor({ PASSWORD_SALT_ROUNDS: '0' }), /PASSWORD_SALT_ROUNDS/);
    assert.throws(() => configFor({ TEMP_PASSWORD_ALPHABET: 'a' }), /TEMP_PASSWORD_ALPHABET/);
    assert.throws(() => configFor({ CSV_INCLUDE_BOM: 'maybe' }), /CSV_INCLUDE_BOM/);
  });

  it('names every invalid variable without exposing its value', () => {
    assert.throws(
      () => configFor({ PORT: '15m', DB_PORT: '70000', MAX_FAILED_LOGINS_PER_IP: '0', NODE_ENV: 'staging' }),
      (error) => {
        assert.match(error.message, /PORT/);
        assert.match(error.message, /DB_PORT/);
        assert.match(error.message, /MAX_FAILED_LOGINS_PER_IP/);
        assert.match(error.message, /NODE_ENV/);
        assert.doesNotMatch(error.message, /15m|70000|staging/);
        return true;
      },
    );
  });

  it('requires the database and JWT settings', () => {
    assert.throws(() => configFor({ DB_NAME: undefined }), /DB_NAME/);
    assert.throws(() => configFor({ DB_USER: '' }), /DB_USER/);
    assert.throws(() => configFor({ JWT_SECRET: undefined }), /JWT_SECRET/);
  });

  it('requires a long JWT secret in production', () => {
    assert.throws(
      () => configFor({ NODE_ENV: 'production', JWT_SECRET: 'secreto-demasiado-corto' }),
      (error) => /JWT_SECRET/.test(error.message) && !/secreto-demasiado-corto/.test(error.message),
    );
    assert.throws(() => configFor({ NODE_ENV: 'production', JWT_SECRET: ' '.repeat(32) }), /JWT_SECRET/);
    assert.doesNotThrow(() => configFor({ ...PRODUCTION, JWT_SECRET: 'a'.repeat(32) }));
    assert.doesNotThrow(() => configFor({ NODE_ENV: 'development', JWT_SECRET: 'change-me' }));
  });

  it('refuses an unsafe production setup and names what is wrong', () => {
    const problem = (overrides, pattern) => assert.throws(() => configFor({ ...PRODUCTION, ...overrides }), pattern);

    problem({ DB_PASSWORD: '' }, /DB_PASSWORD is required/);
    problem({ JWT_SECRET: 'change-me-in-production-please-use-a-random-one' }, /JWT_SECRET looks like a placeholder/);
    problem({ FRONTEND_URL: 'http://app.ejemplo.com' }, /FRONTEND_URL must be the public https address/);
    problem({ FRONTEND_URL: '' }, /FRONTEND_URL must be the public https address/);
    problem({ PUBLIC_API_URL: 'http://api.ejemplo.com' }, /PUBLIC_API_URL must be the public https address/);
    problem({ PUBLIC_API_URL: '' }, /PUBLIC_API_URL must be the public https address/);
    problem({ CORS_ORIGINS: 'http://localhost:5173' }, /CORS_ORIGINS must list the https origins/);
    problem({ CORS_ORIGINS: '*' }, /CORS_ORIGINS must list the https origins/);
    problem({ CORS_ORIGINS: '' }, /CORS_ORIGINS must list the https origins/);
    problem({ MAIL_DRIVER: 'log' }, /MAIL_DRIVER must be resend/);
  });

  it('serves the API docs only outside production unless asked', () => {
    assert.equal(configFor().app.docsEnabled, true);
    assert.equal(configFor(PRODUCTION).app.docsEnabled, false);
    assert.equal(configFor({ ...PRODUCTION, API_DOCS_ENABLED: 'true' }).app.docsEnabled, true);
  });

  it('limits the reset requests and keeps the PDF phone empty by default', () => {
    const config = configFor();

    assert.deepEqual(config.auth.resetRequests, { perEmail: 3, perIp: 10, windowMinutes: 60 });
    assert.equal(config.pdf.defaultPhone, '');
  });
});
