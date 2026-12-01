const db = require('../db');

const positionOf = (employeeColumn, column) =>
  db('employees as oe')
    .join('departments as od', 'od.department_id', 'oe.department_id')
    .join('branches as ob', 'ob.branch_id', 'od.branch_id')
    .join('company as oc', 'oc.company_id', 'ob.company_id')
    .whereRaw('oe.employee_id = ??', [employeeColumn])
    .select(column);

const ascending = (employeeColumn, column) => ({ column: positionOf(employeeColumn, column), order: 'asc' });

const employeeOrder = (employeeColumn, scope) => {
  const company = ascending(employeeColumn, 'oc.folio');
  const branches = [ascending(employeeColumn, 'ob.sort_order'), ascending(employeeColumn, 'ob.branch_name')];
  const number = ascending(employeeColumn, 'oe.employee_number');
  return scope.isGlobal ? [company, ...branches, number] : [...branches, company, number];
};

module.exports = { employeeOrder };
