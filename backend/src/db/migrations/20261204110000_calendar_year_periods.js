const ANNIVERSARY_PERIODS_END = '2026-12-11';

exports.up = (knex) =>
  knex('vacation_entitlements')
    .where('status', 'active')
    .where('period_end', '>', ANNIVERSARY_PERIODS_END)
    .update({ period_end: ANNIVERSARY_PERIODS_END });

exports.down = () => undefined;
