const config = require('../../config');
const notifier = require('../../lib/notify');
const mailer = require('../../lib/mailer');
const { emails } = require('../../lib/emails');
const authRepository = require('../auth/repository');
const noticeNotifier = require('../notices/notifications');

class OpeningNotice {
  async announce(employee, period, days) {
    const reviewers = await noticeNotifier.findReviewers(employee.employee_id);
    await Promise.all([
      this.announceToEmployee(employee, period, days),
      ...reviewers.map((reviewer) => this.announceToReviewer(reviewer, employee, period, days)),
    ]);
  }

  async announceToEmployee(employee, period, days) {
    if (!employee.user_id) return;

    const inserted = await notifier.send({
      user_id: employee.user_id,
      kind: 'period_opened',
      reference: period.start,
      title: 'Ya puedes usar tus vacaciones',
      body: `Se abrió tu periodo del ${notifier.shortDate(period.start)} al ${notifier.shortDate(period.end)}: tienes ${days} por ${period.yearsOfService} años de antigüedad.`,
      link: '/dias',
    });
    if (inserted.length > 0) await this.email(employee, period, days);
  }

  async announceToReviewer(reviewer, employee, period, days) {
    await notifier.send({
      user_id: reviewer.user_id,
      kind: 'team_period_opened',
      reference: `${employee.employee_id}:${period.start}`,
      title: 'Vacaciones abiertas de un empleado',
      body: `A ${employee.employee_name} se le abrieron ${days} de vacaciones, del ${notifier.shortDate(period.start)} al ${notifier.shortDate(period.end)}.`,
      link: '/dias',
    });
  }

  async email(employee, period, days) {
    if (!mailer.canDeliver) return;

    try {
      await mailer.send(
        emails.vacationOpened({
          to: employee.email,
          employeeName: employee.employee_name,
          days,
          start: notifier.shortDate(period.start),
          end: notifier.shortDate(period.end),
          company: await authRepository.companyOf(employee.user_id),
          link: `${config.mail.frontendUrl}/solicitudes`,
        })
      );
    } catch (err) {
      console.error('Could not send the vacation opening email', err);
    }
  }
}

module.exports = new OpeningNotice();
