const mailer = require('../../lib/mailer');
const { emails } = require('../../lib/emails');
const authRepository = require('../auth/repository');
const config = require('../../config');

class AccessNotifier {
  constructor({ mailer, emails, companies, settings }) {
    this.mailer = mailer;
    this.emails = emails;
    this.companies = companies;
    this.settings = settings;
  }

  longDate(value) {
    return new Date(value).toLocaleDateString('es-MX', {
      timeZone: this.settings.timeZone,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  async notify({ account, temporary_password: temporaryPassword }, employeeName) {
    if (!this.mailer.canDeliver) return false;

    try {
      await this.mailer.send(
        this.emails.access({
          employeeName,
          account,
          temporaryPassword,
          expiresAt: this.longDate(account.temporary_password_expires_at),
          company: await this.companies.companyOf(account.user_id),
          link: this.settings.mail.frontendUrl,
        })
      );
      return true;
    } catch (err) {
      console.error('Could not send the access email', err);
      return false;
    }
  }
}

module.exports = new AccessNotifier({ mailer, emails, companies: authRepository, settings: config });
module.exports.AccessNotifier = AccessNotifier;
