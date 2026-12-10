const CrudService = require('../../lib/crud/crud-service');
const db = require('../../db');
const repository = require('./repository');
const access = require('./access');
const accessNotifier = require('./access-notifier');
const rollover = require('../vacation-entitlements/rollover');
const csv = require('../../lib/csv');
const employeeDetails = require('../../lib/employee-details');
const { elapsed, tenure } = require('../../lib/elapsed');
const { toTotalHours, splitHours } = require('../../lib/balance');
const { toMexicanDate } = require('../../lib/mexican-date');
const { AppError } = require('../../lib/app-error');
const { EDITABLE_FIELDS } = require('./fields');

const EXPORT_HEADERS = [
  'NÚMERO DE TRABAJADOR',
  'NOMBRE COMPLETO',
  'SEDE',
  'FECHA DE INGRESO',
  'FECHA DE NACIMIENTO',
  'CORREO',
  'ANTIGÜEDAD',
  'EDAD',
  'DÍAS OTORGADOS',
  'DÍAS USADOS',
  'DÍAS DISPONIBLES',
  'HORAS USADAS',
  'HORAS DISPONIBLES',
  'ESTADO',
];
const STATUS_LABELS = { active: 'Activo', inactive: 'Inactivo' };

class EmployeeService extends CrudService {
  async exportCsv(filters, scope) {
    const rows = await this.repository.exportRows(filters, scope);
    const details = await employeeDetails.find(rows.map((row) => row.employee_id));
    return csv.write([
      EXPORT_HEADERS,
      ...rows.map((row) => {
        const dailyHours = details.get(row.employee_id).daily_hours;
        return [
          row.employee_number,
          row.employee_name,
          `JO ${row.branch_name}`.toUpperCase(),
          toMexicanDate(row.start_date),
          row.birth_date ? toMexicanDate(row.birth_date) : '',
          row.email,
          tenure(row.start_date, row.today),
          row.birth_date ? elapsed(row.birth_date, row.today).years : '',
          ...this.balanceColumns(row, dailyHours),
          STATUS_LABELS[row.status],
        ];
      }),
    ]);
  }

  balanceColumns({ total_days: total, used_days: usedDays, used_hours: usedHours }, dailyHours) {
    if (total === null) return ['', '', '', '', ''];
    const available = splitHours(Math.max(0, total * dailyHours - toTotalHours(usedDays, usedHours, dailyHours)), dailyHours);
    return [total, usedDays, available.days, Number(usedHours), available.hours];
  }

  async findById(id, scope) {
    const employee = await super.findById(id, scope);
    return { ...employee, account: (await access.findAccount(id)) ?? null };
  }

  async create(data, scope) {
    await this.checkReferences(data, scope);
    const created = await db.transaction(async (trx) => {
      const employee = await this.repository.create(this.pick(data), trx);
      if (!data.email) return { ...employee, account: null };
      return { ...employee, ...(await access.grantAccess(employee.employee_id, data.email, trx)) };
    });
    await rollover.openFor(created.employee_id);
    if (!created.account) return created;
    return this.deliverAccess(created, created);
  }

  async deliverAccess(granted, employee) {
    const emailSent = await accessNotifier.notify(granted, employee);
    return { ...granted, temporary_password: undefined, email_sent: emailSent };
  }

  async update(id, data, scope) {
    await this.checkReferences(data, scope);
    const employee = await super.update(id, data, scope);
    if (data.status === 'active') {
      await access.reopenAccount(id);
      await rollover.openFor(id);
    }
    if (data.status === 'inactive') await access.closeAccount(id);
    return employee;
  }

  async remove(id, scope) {
    const employee = await super.remove(id, scope);
    await access.closeAccount(id);
    return employee;
  }

  async resendAccess(id, email, scope) {
    const employee = await this.findById(id, scope);
    const granted = await db.transaction((trx) => access.grantAccess(id, email, trx));
    return this.deliverAccess(granted, employee);
  }

  async checkReferences(data, scope) {
    if (data.department_id !== undefined && !(await scope.allowsDepartment(data.department_id))) {
      throw new AppError('INVALID_DEPARTMENT', 'El departamento no existe');
    }
  }
}

module.exports = new EmployeeService({
  repository,
  editableFields: EDITABLE_FIELDS,
  notFound: { code: 'EMPLOYEE_NOT_FOUND', message: 'El empleado no existe' },
});
