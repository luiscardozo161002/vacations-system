const ACCRUAL_RULES = [
  { rule_id: 1, years_from: 1, years_to: 1, vacation_days: 12, effective_year: 2023, status: 'active' },
  { rule_id: 2, years_from: 2, years_to: 2, vacation_days: 14, effective_year: 2023, status: 'active' },
  { rule_id: 3, years_from: 3, years_to: 3, vacation_days: 16, effective_year: 2023, status: 'active' },
  { rule_id: 4, years_from: 4, years_to: 4, vacation_days: 18, effective_year: 2023, status: 'active' },
  { rule_id: 5, years_from: 5, years_to: 5, vacation_days: 20, effective_year: 2023, status: 'active' },
  { rule_id: 6, years_from: 6, years_to: 10, vacation_days: 22, effective_year: 2023, status: 'active' },
  { rule_id: 7, years_from: 11, years_to: 15, vacation_days: 24, effective_year: 2023, status: 'active' },
  { rule_id: 8, years_from: 16, years_to: 20, vacation_days: 26, effective_year: 2023, status: 'active' },
  { rule_id: 9, years_from: 21, years_to: 25, vacation_days: 28, effective_year: 2023, status: 'active' },
  { rule_id: 10, years_from: 26, years_to: 30, vacation_days: 30, effective_year: 2023, status: 'active' },
  { rule_id: 11, years_from: 31, years_to: 35, vacation_days: 32, effective_year: 2023, status: 'active' },
];

const REASONS = [
  { reason_id: 1, description: 'Permiso Personal', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 2, description: 'Castigo', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 3, description: 'Onomástico', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 4, description: 'Comisión De Trabajo', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 5, description: 'Vacaciones', requires_approval: true, affects_vacation_balance: true },
  { reason_id: 6, description: 'Tiempo Por Tiempo', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 7, description: 'Natalicio', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 8, description: 'Deceso', requires_approval: true, affects_vacation_balance: false },
];

const INSERT_CURRENT_PERIOD_ENTITLEMENTS = `
  INSERT INTO vacation_entitlements
      (employee_id, period_year, years_of_service, rule_id, total_days, used_days, period_start, period_end)
  SELECT
      e.employee_id,
      EXTRACT(YEAR FROM p.period_start)::int,
      p.years,
      r.rule_id,
      r.vacation_days,
      0,
      p.period_start,
      p.period_end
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
  WHERE p.years >= 1
  ON CONFLICT (employee_id, period_start) DO NOTHING
`;

module.exports = { ACCRUAL_RULES, REASONS, INSERT_CURRENT_PERIOD_ENTITLEMENTS };
