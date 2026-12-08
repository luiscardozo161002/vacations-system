const db = require('../../db');
const config = require('../../config');
const notifier = require('../../lib/notify');
const mailer = require('../../lib/mailer');
const { emails } = require('../../lib/emails');
const authRepository = require('../auth/repository');

const TITLES = {
  request: {
    approved: 'Tu solicitud fue aprobada',
    rejected: 'Tu solicitud fue rechazada',
    cancelled: 'Tu solicitud fue cancelada',
  },
  notice: {
    approved: 'Recursos Humanos registró un aviso de ausencia',
    rejected: 'Tu aviso de ausencia fue rechazado',
    cancelled: 'Se canceló tu aviso de ausencia',
  },
};

const LINKS = { request: '/solicitudes', notice: '/avisos' };

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

class NoticeNotifier {
  describeRange({ absence_start_date: start, absence_end_date: end }) {
    return start === end ? `el ${notifier.shortDate(start)}` : `del ${notifier.shortDate(start)} al ${notifier.shortDate(end)}`;
  }

  describeAmount({ days_taken: days, hours_taken: hours, absence_start_time: from, absence_end_time: to }) {
    const parts = [];
    if (days > 0) parts.push(plural(days, 'día'));
    if (Number(hours) > 0) parts.push(plural(Number(hours), 'hora'));
    const amount = parts.join(' y ');
    return from && to ? `${amount} (de ${from.slice(0, 5)} a ${to.slice(0, 5)})` : amount;
  }

  async notifyEmployee(notice, actorUserId) {
    const user = await db('users').where('employee_id', notice.employee_id).first('user_id', 'email');
    if (!user || user.user_id === actorUserId) return;

    await notifier.send({
      user_id: user.user_id,
      kind: `${notice.kind}_${notice.status}`,
      reference: String(notice.notice_id),
      title: TITLES[notice.kind][notice.status],
      body: `${notice.reason_description}, ${this.describeRange(notice)}.`,
      link: LINKS[notice.kind],
    });
    if (notice.kind === 'request' && notice.status === 'approved') await this.emailApproval(user, notice);
  }

  async emailApproval(user, notice) {
    if (!mailer.canDeliver) return;

    try {
      await mailer.send(
        emails.requestApproved({
          to: user.email,
          employeeName: notice.employee_name,
          reason: notice.reason_description,
          range: this.describeRange(notice),
          amount: this.describeAmount(notice),
          company: await authRepository.companyOf(user.user_id),
          link: `${config.mail.frontendUrl}${LINKS.request}`,
        })
      );
    } catch (err) {
      console.error('Could not send the approval email', err);
    }
  }

  findReviewers(employeeId) {
    return db('users as u')
      .join('user_branches as ub', 'ub.user_id', 'u.user_id')
      .join('departments as d', 'd.branch_id', 'ub.branch_id')
      .join('employees as e', 'e.department_id', 'd.department_id')
      .join('roles as r', 'r.role_id', 'u.role_id')
      .where('e.employee_id', employeeId)
      .where('u.status', 'active')
      .whereNot('r.role_code', config.roles.global)
      .whereRaw("'approve' = ANY(u.review_actions)")
      .select('u.user_id', 'u.username', 'u.email');
  }

  async emailReviewer(reviewer, notice) {
    await mailer.send(
      emails.reviewRequest({
        reviewer,
        employeeName: notice.employee_name,
        reason: notice.reason_description,
        range: this.describeRange(notice),
        amount: this.describeAmount(notice),
        company: await authRepository.companyOf(reviewer.user_id),
        link: `${config.mail.frontendUrl}${LINKS.request}`,
      })
    );
  }

  async notifyReviewers(notice) {
    if (!mailer.canDeliver) return;

    try {
      const reviewers = await this.findReviewers(notice.employee_id);
      await Promise.all(reviewers.map((reviewer) => this.emailReviewer(reviewer, notice)));
    } catch (err) {
      console.error('Could not send the review request email', err);
    }
  }
}

module.exports = new NoticeNotifier();
