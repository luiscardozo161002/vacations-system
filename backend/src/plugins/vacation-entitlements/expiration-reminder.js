const config = require('../../config');
const notifier = require('../../lib/notify');
const mailer = require('../../lib/mailer');
const { emails } = require('../../lib/emails');
const authRepository = require('../auth/repository');
const noticeNotifier = require('../notices/notifications');

class ExpirationReminder {
  async remind(employee, { left, end }) {
    const date = notifier.shortDate(end);
    const reviewers = await noticeNotifier.findReviewers(employee.employee_id);
    const results = await Promise.all([
      this.remindEmployee(employee, left, date, end),
      ...reviewers.map((reviewer) => this.remindReviewer(reviewer, employee, left, date, end)),
    ]);
    return results.some(Boolean);
  }

  async remindEmployee(employee, left, date, end) {
    if (!employee.user_id) return false;

    const inserted = await notifier.send({
      user_id: employee.user_id,
      kind: 'period_expiring',
      reference: end,
      title: 'Tus vacaciones están por vencer',
      body: `Te quedan ${left} y vencen el ${date}. Lo que no uses se pierde.`,
      link: '/solicitudes',
    });
    if (inserted.length > 0) await this.email(employee, left, date);
    return inserted.length > 0;
  }

  async remindReviewer(reviewer, employee, left, date, end) {
    const inserted = await notifier.send({
      user_id: reviewer.user_id,
      kind: 'team_period_expiring',
      reference: `${employee.employee_id}:${end}`,
      title: 'Vacaciones por vencer de un empleado',
      body: `A ${employee.employee_name} le quedan ${left} y vencen el ${date}.`,
      link: '/dias',
    });
    return inserted.length > 0;
  }

  async email(employee, left, date) {
    if (!mailer.canDeliver) return;

    try {
      await mailer.send(
        emails.vacationExpiring({
          to: employee.email,
          employeeName: employee.employee_name,
          left,
          date,
          company: await authRepository.companyOf(employee.user_id),
          link: `${config.mail.frontendUrl}/solicitudes`,
        })
      );
    } catch (err) {
      console.error('Could not send the expiration reminder email', err);
    }
  }
}

module.exports = new ExpirationReminder();
