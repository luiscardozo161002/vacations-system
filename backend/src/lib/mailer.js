const config = require('../config');
const { LogMailDriver, ResendMailDriver } = require('./mail-drivers');

class Mailer {
  constructor(settings, drivers) {
    this.settings = settings;
    this.drivers = drivers;
  }

  get canDeliver() {
    return this.settings.mail.driver !== 'log' || this.settings.env !== 'production';
  }

  send(message) {
    return this.drivers[this.settings.mail.driver].send(message);
  }
}

module.exports = new Mailer(config, {
  log: new LogMailDriver(),
  resend: new ResendMailDriver(config.mail),
});
