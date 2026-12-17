const fs = require('fs');
const path = require('path');
const config = require('../config');

const JO_LOGO = fs.readFileSync(path.join(__dirname, '../assets/jo_oficial.png'));

const COMPANIES = [
  {
    company_id: 1,
    folio: 'JOR',
    company_name: 'JUÁREZ DE ORIENTE S.A. DE C.V.',
    rfc: 'JOR070518U13',
    color: '#2563eb',
    logo_data: JO_LOGO,
    logo_type: 'image/png',
    location: '4 Norte 8 B5, Col. Centro, Tecamachalco, Puebla, CP. 75480',
    status: 'active',
  },
];

const BRANCHES = [
  {
    branch_id: 1,
    company_id: 1,
    code: 'JOR_CAMP',
    branch_name: 'Campeche',
    sort_order: 2,
    location: 'PUERTO DE SEYBAPLAYA, CAMPECHE',
  },
  { branch_id: 2, company_id: 1, code: 'JOR_PUEB', branch_name: 'Puebla', sort_order: 3 },
  {
    branch_id: 3,
    company_id: 1,
    code: 'JOR_HGO',
    branch_name: 'Hidalgo',
    sort_order: 1,
    location: 'AV. Tulancingo 103 edif. B int 3 Col San Miguel Vindhó.\nTula de Allende, Hidalgo. Código Postal: 42842',
  },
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

const SEED_EMPLOYEES_FILE = path.resolve(__dirname, '../..', config.seed.employeesFile);
const SEED_NOTICES_FILE = path.resolve(__dirname, '../..', config.seed.noticesFile);

const readList = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);

const loadEmployees = (file = SEED_EMPLOYEES_FILE) => readList(file);

const loadNotices = (file = SEED_NOTICES_FILE) => readList(file);

const SHIFT_BY_CODE = Object.fromEntries(SHIFTS.map(({ code, shift_id }) => [code, shift_id]));

const toEmployee = ({ employee_number, employee_name, branch, start_date, birth_date, shift }) => {
  if (!DEPARTMENT_BY_BRANCH[branch]) throw new Error(`Employee ${employee_number} has an unknown branch: ${branch}`);
  if (shift && !SHIFT_BY_CODE[shift]) throw new Error(`Employee ${employee_number} has an unknown shift: ${shift}`);
  return {
    department_id: DEPARTMENT_BY_BRANCH[branch],
    shift_id: shift ? SHIFT_BY_CODE[shift] : null,
    employee_number,
    employee_name,
    start_date,
    birth_date,
    status: 'active',
  };
};

module.exports = { COMPANIES, BRANCHES, SHIFTS, SHIFT_SCHEDULES, DEPARTMENTS, loadEmployees, loadNotices, toEmployee };
