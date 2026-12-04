require('./env');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mailer = require('../src/lib/mailer');
const config = require('../src/config');

const MESSAGE = { to: 'ana@ejemplo.com', subject: 'Hola', text: 'texto', html: '<p>texto</p>' };

describe('envío con Resend', () => {
  const useResend = (t) => {
    const silenced = mailer.send;
    delete mailer.send;
    t.after(() => {
      mailer.send = silenced;
    });
    t.mock.property(config.mail, 'driver', 'resend');
    t.mock.property(config.mail, 'resendApiKey', 're_llave_de_prueba');
  };

  it('manda el correo a la API con la llave y el remitente configurados', async (t) => {
    useResend(t);
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, text: async () => '{"id":"1"}' }));

    await mailer.send(MESSAGE);

    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer re_llave_de_prueba');
    assert.deepEqual(JSON.parse(options.body), { from: config.mail.from, ...MESSAGE });
  });

  it('falla con el motivo cuando Resend rechaza el correo', async (t) => {
    useResend(t);
    t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403, text: async () => 'dominio no verificado' }));

    await assert.rejects(mailer.send(MESSAGE), /403.*dominio no verificado/);
  });
});

describe('cuándo se puede entregar', () => {
  it('en producción con el driver de consola no hay entrega real', (t) => {
    t.mock.property(config, 'env', 'production');
    t.mock.property(config.mail, 'driver', 'log');

    assert.equal(mailer.canDeliver, false);
  });

  it('en producción con Resend sí', (t) => {
    t.mock.property(config, 'env', 'production');
    t.mock.property(config.mail, 'driver', 'resend');

    assert.equal(mailer.canDeliver, true);
  });
});