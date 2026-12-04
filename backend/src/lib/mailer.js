const config = require('../config');

const RESEND_URL = 'https://api.resend.com/emails';

const DRIVERS = {
  log: ({ to, subject, text }) => console.log(`[mail] to: ${to}
subject: ${subject}
${text}`),

  resend: async ({ to, subject, text, html }) => {
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.mail.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.mail.from, to, subject, text, html }),
      signal: AbortSignal.timeout(config.mail.timeoutMs),
    });
    if (!response.ok) throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
  },
};

class Mailer {
  get canDeliver() {
    return config.mail.driver !== 'log' || config.env !== 'production';
  }

  send(message) {
    return DRIVERS[config.mail.driver](message);
  }
}

module.exports = new Mailer();
