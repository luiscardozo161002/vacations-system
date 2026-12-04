const db = require('../../db');
const { AppError } = require('../../lib/app-error');
const temporaryPassword = require('../../lib/temporary-password');
const mailer = require('../../lib/mailer');
const { accessEmail } = require('../../lib/emails');
const authRepository = require('../auth/repository');
const config = require('../../config');

const longDate = (value) =>
  new Date(value).toLocaleDateString('es-MX', { timeZone: config.timeZone, day: 'numeric', month: 'long', year: 'numeric' });

const ACCOUNT_COLUMNS = [
  'u.user_id',
  'u.username',
  'u.email',
  'u.status',
  'u.must_change_password',
  'u.temporary_password_expires_at',
  'u.last_login_at',
  'r.role_code',
];

class EmployeeAccess {
  findAccount(employeeId, trx = db) {
    return trx('users as u')
      .join('roles as r', 'r.role_id', 'u.role_id')
      .where('u.employee_id', employeeId)
      .first(ACCOUNT_COLUMNS);
  }

  async closeAccount(employeeId) {
    const accounts = db('users').where('employee_id', employeeId);
    await db('user_sessions')
      .whereIn('user_id', accounts.clone().select('user_id'))
      .whereNull('revoked_at')
      .update({ revoked_at: db.fn.now() });
    await accounts.update({ status: 'inactive', updated_at: db.fn.now() });
  }

  async reopenAccount(employeeId) {
    await db('users')
      .where({ employee_id: employeeId, status: 'inactive' })
      .update({ status: 'active', failed_login_attempts: 0, locked_until: null, updated_at: db.fn.now() });
  }

  async grantAccess(employeeId, email, trx) {
    const account = await this.findAccount(employeeId, trx);
    if (!account && !email) throw new AppError('EMAIL_REQUIRED', 'Captura el correo del empleado para crear su acceso');

    const temporaryPassword = account
      ? await this.renewAccount(account, email, trx)
      : await this.createAccount(employeeId, email, trx);
    return { account: await this.findAccount(employeeId, trx), temporary_password: temporaryPassword };
  }

  async sendEmail({ account, temporary_password: plain }, employeeName) {
    if (!mailer.canDeliver) return false;

    try {
      await mailer.send(
        accessEmail({
          employeeName,
          account,
          temporaryPassword: plain,
          expiresAt: longDate(account.temporary_password_expires_at),
          company: await authRepository.companyOf(account.user_id),
          link: config.mail.frontendUrl,
        })
      );
      return true;
    } catch (err) {
      console.error('Could not send the access email', err);
      return false;
    }
  }

  async availableUsername(email, trx) {
    const base = email.split('@')[0].toLowerCase().slice(0, 45);
    const taken = new Set(await trx('users').whereILike('username', `${base}%`).pluck('username'));
    let candidate = base;
    for (let suffix = 2; taken.has(candidate); suffix += 1) candidate = `${base}${suffix}`;
    return candidate;
  }

  async createAccount(employeeId, email, trx) {
    const role = await trx('roles').where('role_code', 'EMPLOYEE').first('role_id');
    const { plain, fields } = await temporaryPassword.issue();
    await trx('users').insert({
      employee_id: employeeId,
      role_id: role.role_id,
      username: await this.availableUsername(email, trx),
      email,
      ...fields,
    });
    return plain;
  }

  async renewAccount(account, email, trx) {
    if (account.role_code !== 'EMPLOYEE') {
      throw new AppError(
        'ACCOUNT_NOT_EMPLOYEE',
        'Este empleado tiene una cuenta administrativa; su acceso se gestiona en Usuarios'
      );
    }
    const { plain, fields } = await temporaryPassword.issue();
    await trx('users')
      .where('user_id', account.user_id)
      .update({
        ...fields,
        ...(email ? { email } : {}),
        status: account.status === 'locked' ? 'active' : account.status,
        failed_login_attempts: 0,
        locked_until: null,
        updated_at: trx.fn.now(),
      });
    await trx('user_sessions')
      .where('user_id', account.user_id)
      .whereNull('revoked_at')
      .update({ revoked_at: trx.fn.now() });
    return plain;
  }
}

module.exports = new EmployeeAccess();
