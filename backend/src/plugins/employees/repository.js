const CrudRepository = require('../../lib/crud/crud-repository');
const db = require('../../db');
const Employee = require('./model');
const { COLUMNS } = require('./fields');
const { whereAnyOf, whereDateBetween } = require('../../lib/list-query');
const { whereEmployee } = require('../../lib/employee-filter');
const { employeeOrder } = require('../../lib/employee-order');

class EmployeeRepository extends CrudRepository {
  constructor() {
    super({ model: Employee, columns: COLUMNS, primaryKey: 'employee_id', hasUpdatedAt: true });
  }

  defaultSortFor(scope) {
    return employeeOrder('employees.employee_id', scope);
  }

  restrictToScope(query, scope) {
    return scope.restrictEmployees(query, 'employees.employee_id');
  }

  applyFilters(query, { status, hired_from, hired_to, ...filters }) {
    whereEmployee(query, 'employees.employee_id', filters);
    whereAnyOf(query, 'employees.status', status);
    return whereDateBetween(query, 'employees.start_date', hired_from, hired_to);
  }

  exportRows(filters, scope) {
    const query = this.model.query();
    this.restrictToScope(query, scope);
    this.applyFilters(query, filters);

    return query
      .join('departments as d', 'd.department_id', 'employees.department_id')
      .join('branches as b', 'b.branch_id', 'd.branch_id')
      .leftJoin('users as u', 'u.employee_id', 'employees.employee_id')
      .leftJoin('vacation_entitlements as v', (join) =>
        join
          .on('v.employee_id', 'employees.employee_id')
          .andOn('v.status', db.raw('?', 'active'))
          .andOn('v.period_start', '<=', db.raw('CURRENT_DATE'))
          .andOn('v.period_end', '>=', db.raw('CURRENT_DATE'))
      )
      .orderBy(employeeOrder('employees.employee_id', scope))
      .select(
        'employees.employee_id',
        'employees.employee_number',
        'employees.employee_name',
        'b.branch_name',
        'employees.start_date',
        'employees.birth_date',
        'u.email',
        'employees.status',
        'v.total_days',
        'v.used_days',
        'v.used_hours',
        db.raw("to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today")
      );
  }

  create(data, trx) {
    return this.model.query(trx).insert(data).returning(this.columns);
  }
}

module.exports = new EmployeeRepository();
