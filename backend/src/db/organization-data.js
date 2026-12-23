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
  {
    company_id: 2,
    folio: 'THH',
    company_name: 'TRANSPORTES HIDRO HIDALGUENSES S.A. DE C.V.',
    rfc: 'THH981218DS0',
    color: '#059669',
    location: 'AV. Tulancingo 103 edif. B int 3 Col San Miguel Vindhó.\nTula de Allende, Hidalgo. Código Postal: 42842',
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
  { branch_id: 4, company_id: 2, code: 'THH_HGO', branch_name: 'Hidalgo', sort_order: 4 },
  { branch_id: 5, company_id: 2, code: 'THH_PUE', branch_name: 'Puebla', sort_order: 5 },
  { branch_id: 6, company_id: 2, code: 'THH_AGS', branch_name: 'Aguascalientes', sort_order: 6 },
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
  { department_id: 3, branch_id: 4, code: 'THH_HGO_OFI', department_name: 'Oficina', status: 'active' },
  { department_id: 4, branch_id: 4, code: 'THH_HGO_OPE', department_name: 'Operativo', status: 'active' },
  { department_id: 5, branch_id: 5, code: 'THH_PUE_OFI', department_name: 'Oficina', status: 'active' },
  { department_id: 6, branch_id: 5, code: 'THH_PUE_OPE', department_name: 'Operativo', status: 'active' },
  { department_id: 7, branch_id: 6, code: 'THH_AGS_OPE', department_name: 'Operativo', status: 'active' },
];

const DEPARTMENT_BY_BRANCH = { Campeche: 1, Hidalgo: 2 };
const DEPARTMENT_BY_CODE = Object.fromEntries(DEPARTMENTS.map(({ code, department_id }) => [code, department_id]));

const SEED_EMPLOYEES_FILE = path.resolve(__dirname, '../..', config.seed.employeesFile);
const SEED_NOTICES_FILE = path.resolve(__dirname, '../..', config.seed.noticesFile);

const readList = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);

const loadEmployees = (file = SEED_EMPLOYEES_FILE) => readList(file);

const loadNotices = (file = SEED_NOTICES_FILE) => readList(file);

const SHIFT_BY_CODE = Object.fromEntries(SHIFTS.map(({ code, shift_id }) => [code, shift_id]));

const departmentOf = ({ employee_number, branch, department }, departmentIds) => {
  const departmentId = department ? departmentIds[department] : DEPARTMENT_BY_BRANCH[branch];
  if (departmentId) return departmentId;
  throw new Error(
    department
      ? `Employee ${employee_number} has an unknown department: ${department}`
      : `Employee ${employee_number} has an unknown branch: ${branch}`
  );
};

const toEmployee = (employee, departmentIds = DEPARTMENT_BY_CODE) => {
  const { employee_number, employee_name, start_date, birth_date, shift } = employee;
  if (shift && !SHIFT_BY_CODE[shift]) throw new Error(`Employee ${employee_number} has an unknown shift: ${shift}`);
  return {
    department_id: departmentOf(employee, departmentIds),
    shift_id: shift ? SHIFT_BY_CODE[shift] : null,
    employee_number,
    employee_name,
    start_date,
    birth_date,
    status: 'active',
  };
};

module.exports = { COMPANIES, BRANCHES, SHIFTS, SHIFT_SCHEDULES, DEPARTMENTS, loadEmployees, loadNotices, toEmployee };
