const fs = require('fs');
const path = require('path');
const config = require('../../config');
const { resetSequence } = require('../seed-helpers');

const BACKEND_ROOT = path.join(__dirname, '../../..');
const EMPLOYEES_FILE = path.resolve(BACKEND_ROOT, config.seed.employeesFile);

const COMPANIES = [
  {
    company_id: 1,
    folio: 'JOR',
    company_name: 'JUÁREZ DE ORIENTE S.A. DE C.V.',
    rfc: 'JOR070518U13',
    color: '#2563eb',
    logo: 'https://i.ibb.co/1G6wdv02/Logo-JO-Profile.png',
    location: '4 Norte 8 B5, Col. Centro, Tecamachalco, Puebla, CP. 75480',
    status: 'active',
  },
];

const BRANCHES = [
  { branch_id: 1, company_id: 1, code: 'JOR_CAMP', branch_name: 'Campeche', sort_order: 2 },
  { branch_id: 2, company_id: 1, code: 'JOR_PUEB', branch_name: 'Puebla', sort_order: 3 },
  { branch_id: 3, company_id: 1, code: 'JOR_HGO', branch_name: 'Hidalgo', sort_order: 1 },
];

const SHIFTS = [
  { shift_id: 1, code: 'OFICINAS', shift_name: 'Oficinas', number_days: 5 },
  { shift_id: 2, code: 'OPERACIONES', shift_name: 'Operaciones', number_days: 6 },
];

const SHIFT_SCHEDULES = [
  { shift_id: 1, day_of_week: 1, is_working_day: true, check_in_time: '07:00', check_out_time: '16:00' },
  { shift_id: 1, day_of_week: 2, is_working_day: true, check_in_time: '07:00', check_out_time: '16:00' },
  { shift_id: 1, day_of_week: 3, is_working_day: true, check_in_time: '07:00', check_out_time: '16:00' },
  { shift_id: 1, day_of_week: 4, is_working_day: true, check_in_time: '07:00', check_out_time: '16:00' },
  { shift_id: 1, day_of_week: 5, is_working_day: true, check_in_time: '07:00', check_out_time: '16:00' },
  { shift_id: 1, day_of_week: 6, is_working_day: false, check_in_time: null, check_out_time: null },
  { shift_id: 1, day_of_week: 7, is_working_day: false, check_in_time: null, check_out_time: null },
  { shift_id: 2, day_of_week: 1, is_working_day: true, check_in_time: '07:00', check_out_time: '15:00' },
  { shift_id: 2, day_of_week: 2, is_working_day: true, check_in_time: '07:00', check_out_time: '15:00' },
  { shift_id: 2, day_of_week: 3, is_working_day: true, check_in_time: '07:00', check_out_time: '15:00' },
  { shift_id: 2, day_of_week: 4, is_working_day: true, check_in_time: '07:00', check_out_time: '15:00' },
  { shift_id: 2, day_of_week: 5, is_working_day: true, check_in_time: '07:00', check_out_time: '15:00' },
  { shift_id: 2, day_of_week: 6, is_working_day: true, check_in_time: '07:00', check_out_time: '13:00' },
  { shift_id: 2, day_of_week: 7, is_working_day: false, check_in_time: null, check_out_time: null },
];

const DEPARTMENTS = [
  { department_id: 1, branch_id: 1, code: 'JOSC', department_name: 'JO Campeche', status: 'active' },
  { department_id: 2, branch_id: 3, code: 'JOSH', department_name: 'JO Hidalgo', status: 'active' },
];

const DEPARTMENT_BY_BRANCH = { Campeche: 1, Hidalgo: 2 };

const loadEmployees = () => (fs.existsSync(EMPLOYEES_FILE) ? JSON.parse(fs.readFileSync(EMPLOYEES_FILE, 'utf8')) : []);

const toEmployee = ({ employee_number, employee_name, branch, start_date, birth_date }) => ({
  department_id: DEPARTMENT_BY_BRANCH[branch],
  employee_number,
  employee_name,
  start_date,
  birth_date,
  status: 'active',
});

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

  const employees = loadEmployees().map(toEmployee);
  if (employees.length > 0) await knex('employees').insert(employees);
};
