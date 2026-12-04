process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'vacations_test';
process.env.MAIL_DRIVER = 'log';
process.env.MAX_FAILED_LOGINS_PER_IP ??= '10000';
process.env.MAX_RESET_REQUESTS_PER_IP ??= '10000';
process.env.MAX_RESET_REQUESTS_PER_EMAIL ??= '10000';

if (!process.env.DB_NAME.endsWith('_test')) {
  throw new Error(`La base de pruebas debe terminar en _test (se recibio "${process.env.DB_NAME}")`);
}

require('../src/lib/mailer').send = () => {};
