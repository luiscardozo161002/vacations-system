exports.up = async function (knex) {
  await knex.raw(`
    DELETE FROM notifications n
    USING vacation_entitlements v
    WHERE v.advanced_days > 0
      AND v.used_days >= v.total_days - v.advanced_days
      AND (
        (n.kind = 'team_period_expiring' AND n.reference = v.employee_id::text || ':' || v.period_end::text)
        OR (
          n.kind = 'period_expiring'
          AND n.reference = v.period_end::text
          AND n.user_id IN (SELECT u.user_id FROM users u WHERE u.employee_id = v.employee_id)
        )
      )
  `);
};

exports.down = async function () {};
