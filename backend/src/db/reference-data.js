const { PERIOD_START_MONTH_DAY, PERIOD_END_MONTH_DAY } = require('../lib/periods');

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
      y.year,
      s.years,
      r.rule_id,
      COALESCE(listed.vacation_days, r.vacation_days),
      0,
      GREATEST((y.year || '-${PERIOD_START_MONTH_DAY}')::date, e.start_date),
      (y.year || '-${PERIOD_END_MONTH_DAY}')::date
  FROM employees e
  CROSS JOIN (SELECT EXTRACT(YEAR FROM CURRENT_DATE)::int AS year) y
  LEFT JOIN jsonb_to_recordset(?::jsonb) AS listed(employee_number text, seniority_years int, vacation_days int)
      ON listed.employee_number = e.employee_number
  CROSS JOIN LATERAL (
      SELECT COALESCE(listed.seniority_years, GREATEST(1, y.year - EXTRACT(YEAR FROM e.start_date)::int)) AS years
  ) s
  JOIN vacation_accrual_rules r
      ON s.years BETWEEN r.years_from AND COALESCE(r.years_to, 999)
     AND r.status = 'active'
     AND r.effective_year = (SELECT MAX(effective_year) FROM vacation_accrual_rules WHERE effective_year <= y.year)
  WHERE EXTRACT(YEAR FROM e.start_date)::int <= y.year
  ON CONFLICT (employee_id, period_year) DO NOTHING
`;

const insertCurrentPeriodEntitlements = (knex, listedEmployees = []) =>
  knex.raw(INSERT_CURRENT_PERIOD_ENTITLEMENTS, [JSON.stringify(listedEmployees)]);

module.exports = { ACCRUAL_RULES, REASONS, insertCurrentPeriodEntitlements };
