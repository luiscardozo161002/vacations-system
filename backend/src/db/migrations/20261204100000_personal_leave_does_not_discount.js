const { toTotalHours, splitHours } = require('../../lib/balance');
const { DEFAULT_SCHEDULE, shiftDailyHours } = require('../../lib/request-breakdown');

const REASON = 'Permiso Personal';

const dailyHoursOf = async (knex, shiftId) =>
  shiftDailyHours(
    shiftId
      ? await knex('shift_schedules')
          .where('shift_id', shiftId)
          .select('day_of_week', 'is_working_day', 'check_in_time', 'check_out_time')
      : DEFAULT_SCHEDULE
  );

exports.up = async (knex) => {
  const reason = await knex('reasons').where('description', REASON).first('reason_id');
  if (!reason) return;

  await knex('reasons').where('reason_id', reason.reason_id).update({ affects_vacation_balance: false });

  const discounted = await knex('notices as n')
    .join('employees as e', 'e.employee_id', 'n.employee_id')
    .where({ 'n.reason_id': reason.reason_id, 'n.status': 'approved' })
    .whereNotNull('n.entitlement_id')
    .select('n.notice_id', 'n.entitlement_id', 'n.days_taken', 'n.hours_taken', 'e.shift_id');

  for (const notice of discounted) {
    const dailyHours = await dailyHoursOf(knex, notice.shift_id);
    const entitlement = await knex('vacation_entitlements')
      .where('entitlement_id', notice.entitlement_id)
      .first('used_days', 'used_hours');
    const remaining =
      toTotalHours(entitlement.used_days, entitlement.used_hours, dailyHours) -
      toTotalHours(notice.days_taken, notice.hours_taken, dailyHours);
    const used = splitHours(Math.max(0, remaining), dailyHours);

    await knex('vacation_entitlements')
      .where('entitlement_id', notice.entitlement_id)
      .update({ used_days: used.days, used_hours: used.hours });
    await knex('notices').where('notice_id', notice.notice_id).update({ entitlement_id: null });
  }
};

exports.down = (knex) => knex('reasons').where('description', REASON).update({ affects_vacation_balance: true });
