const path = require('path');
const config = require('../../config');
const { resetSequence } = require('../seed-helpers');
const { COMPANIES, BRANCHES, SHIFTS, SHIFT_SCHEDULES, DEPARTMENTS, loadEmployees, toEmployee } = require('../organization-data');

const BACKEND_ROOT = path.join(__dirname, '../../..');
const EMPLOYEES_FILE = path.resolve(BACKEND_ROOT, config.seed.employeesFile);

exports.seed = async function (knex) {
  await knex('company').insert(COMPANIES);
  await resetSequence(knex, 'company', 'company_id');

  await knex('branches').insert(BRANCHES);
  await resetSequence(knex, 'branches', 'branch_id');

  await knex('shifts').insert(SHIFTS);
  await resetSequence(knex, 'shifts', 'shift_id');

  await knex('shift_schedules').insert(SHIFT_SCHEDULES);

  await knex('departments').insert(DEPARTMENTS);
  await resetSequence(knex, 'departments', 'department_id');

  const employees = loadEmployees(EMPLOYEES_FILE).map(toEmployee);
  if (employees.length > 0) await knex('employees').insert(employees);
};
