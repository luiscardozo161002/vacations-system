const MOVE_ACTIVE_PERIODS_TO_THE_LAST_ANNIVERSARY = `
  UPDATE vacation_entitlements ve
  SET period_year = EXTRACT(YEAR FROM p.period_start)::int,
      years_of_service = p.years,
      rule_id = r.rule_id,
      total_days = r.vacation_days,
      period_start = p.period_start,
      period_end = p.period_end
  FROM employees e
  CROSS JOIN LATERAL (
      SELECT EXTRACT(YEAR FROM CURRENT_DATE)::int - EXTRACT(YEAR FROM e.start_date)::int AS gap
  ) g
  CROSS JOIN LATERAL (
      SELECT g.gap - (e.start_date + g.gap * INTERVAL '1 year' > CURRENT_DATE)::int AS years
  ) c
  CROSS JOIN LATERAL (
      SELECT
          c.years,
          (e.start_date + c.years * INTERVAL '1 year')::date AS period_start,
          (e.start_date + (c.years + 1) * INTERVAL '1 year' - INTERVAL '1 day')::date AS period_end
  ) p
  JOIN vacation_accrual_rules r
      ON p.years BETWEEN r.years_from AND COALESCE(r.years_to, 999)
     AND r.status = 'active'
     AND r.effective_year = (
         SELECT MAX(effective_year) FROM vacation_accrual_rules WHERE effective_year <= EXTRACT(YEAR FROM p.period_start)
     )
  WHERE ve.employee_id = e.employee_id
    AND ve.status = 'active'
    AND p.years >= 1
`;

const CLOSE_PERIODS_OF_EMPLOYEES_WITHOUT_A_FULL_YEAR = `
  UPDATE vacation_entitlements ve
  SET status = 'inactive'
  FROM employees e
  WHERE ve.employee_id = e.employee_id
    AND ve.status = 'active'
    AND e.start_date + INTERVAL '1 year' > CURRENT_DATE
`;

exports.up = async function (knex) {
  await knex.raw('ALTER TABLE vacation_entitlements DROP CONSTRAINT uq_vacation_entitlements');
  await knex.raw('CREATE UNIQUE INDEX uq_vacation_entitlements_start ON vacation_entitlements (employee_id, period_start)');
  await knex.raw(CLOSE_PERIODS_OF_EMPLOYEES_WITHOUT_A_FULL_YEAR);
  await knex.raw(MOVE_ACTIVE_PERIODS_TO_THE_LAST_ANNIVERSARY);
};

exports.down = async function (knex) {
  await knex.raw('DROP INDEX uq_vacation_entitlements_start');
  await knex.raw(
    'ALTER TABLE vacation_entitlements ADD CONSTRAINT uq_vacation_entitlements UNIQUE (employee_id, period_year)'
  );
};
