const { resetSequence } = require('./seed-helpers');
const { ACCRUAL_RULES, REASONS, INSERT_CURRENT_PERIOD_ENTITLEMENTS } = require('./reference-data');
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

const assignShifts = async (knex, employees) => {
  let assigned = 0;
  for (const { employee_number, shift_id } of employees.filter((employee) => employee.shift_id)) {
    assigned += await knex('employees').where({ employee_number }).whereNull('shift_id').update({ shift_id });
  }
  return assigned;
};

const loadBaseData = async (knex, { employeesFile }) => {
  const inserted = {};

  for (const { table, key, rows } of BASE_TABLES) {
    inserted[table] = await insertMissing(knex, table, rows);
    if (key) await resetSequence(knex, table, key);
  }

  const departments = await knex('departments').select('code', 'department_id');
  const departmentIds = Object.fromEntries(departments.map(({ code, department_id }) => [code, department_id]));
  const employees = loadEmployees(employeesFile).map((employee) => toEmployee(employee, departmentIds));
  inserted.employees = await insertMissing(knex, 'employees', employees);
  inserted.employee_shifts = await assignShifts(knex, employees);
  inserted.vacation_entitlements = (await knex.raw(INSERT_CURRENT_PERIOD_ENTITLEMENTS)).rowCount;

  return inserted;
};

module.exports = { loadBaseData };
