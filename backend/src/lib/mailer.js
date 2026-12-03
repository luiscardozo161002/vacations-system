const config = require('../config');

const DRIVERS = {
  log: ({ to, subject, text }) => console.log(`[mail] to: ${to}
subject: ${subject}
${text}`),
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
