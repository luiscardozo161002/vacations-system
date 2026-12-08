const { resetSequence } = require('./seed-helpers');
const { ACCRUAL_RULES, REASONS, insertCurrentPeriodEntitlements } = require('./reference-data');
const { COMPANIES, BRANCHES, SHIFTS, SHIFT_SCHEDULES, DEPARTMENTS, loadEmployees, toEmployee } = require('./organization-data');

const BASE_TABLES = [
  { table: 'company', key: 'company_id', rows: COMPANIES },
  { table: 'branches', key: 'branch_id', rows: BRANCHES },
  { table: 'shifts', key: 'shift_id', rows: SHIFTS },
  { table: 'shift_schedules', rows: SHIFT_SCHEDULES },
  { table: 'departments', key: 'department_id', rows: DEPARTMENTS },
  { table: 'vacation_accrual_rules', key: 'rule_id', rows: ACCRUAL_RULES },
  { table: 'reasons', key: 'reason_id', rows: REASONS },
];

const insertMissing = async (knex, table, rows) => {
  if (rows.length === 0) return 0;
  const inserted = await knex(table).insert(rows).onConflict().ignore().returning('*');
  return inserted.length;
};

const loadBaseData = async (knex, { employeesFile }) => {
  const inserted = {};

  for (const { table, key, rows } of BASE_TABLES) {
    inserted[table] = await insertMissing(knex, table, rows);
    if (key) await resetSequence(knex, table, key);
  }

  const employees = loadEmployees(employeesFile);
  inserted.employees = await insertMissing(knex, 'employees', employees.map(toEmployee));
  inserted.vacation_entitlements = (await insertCurrentPeriodEntitlements(knex, employees)).rowCount;

  return inserted;
};

module.exports = { loadBaseData };
