const config = require('../../config');
const db = require('../../db');
const CrudService = require('../../lib/crud/crud-service');
const { anniversaryPeriod } = require('../../lib/periods');
const repository = require('./repository');
const { AppError } = require('../../lib/app-error');
const { EDITABLE_FIELDS } = require('./fields');
const employeeDetails = require('../../lib/employee-details');
const { EPSILON, toTotalHours, splitHours } = require('../../lib/balance');

class VacationEntitlementService extends CrudService {
  async list(filters, scope) {
    const page = await super.list(filters, scope);
    return { ...page, data: await this.describeAll(page.data) };
  }

  async findById(id, scope) {
    return this.describe(await super.findById(id, scope));
  }

  async create(data, scope) {
    await this.checkReferences(data, scope);
    return this.describe(await super.create(data, scope));
  }

  async update(id, data, scope) {
    await this.checkReferences(data, scope);
    await this.checkUsage(id, data, scope);
    return this.describe(await super.update(id, data, scope));
  }

  async advance(id, scope) {
    await super.findById(id, scope);

    const advanced = await db.transaction(async (trx) => {
      const current = await trx('vacation_entitlements').where('entitlement_id', id).forUpdate().first();
      const { today } = await trx.first(trx.raw("to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today"));

      if (current.status !== 'active' || current.period_end < today) {
        throw new AppError('PERIOD_NOT_OPEN', 'Solo se pueden adelantar los días de un periodo vigente');
      }
      if (current.advanced_days > 0) {
        throw new AppError('ALREADY_ADVANCED', 'Ya se adelantaron los días del siguiente periodo');
      }

      const { start_date: startDate } = await trx('employees').where('employee_id', current.employee_id).first('start_date');
      const next = anniversaryPeriod(startDate, current.years_of_service + 1);
      const rule = await this.repository.findRule(next.yearsOfService, Number(next.start.slice(0, 4)), trx);
      if (!rule) throw new AppError('NO_ACCRUAL_RULE', `No hay regla para ${next.yearsOfService} años de antigüedad`);

      const [row] = await trx('vacation_entitlements')
        .where('entitlement_id', id)
        .update({ total_days: current.total_days + rule.vacation_days, advanced_days: rule.vacation_days })
        .returning('*');
      return row;
    });

    return this.describe(advanced);
  }

  async checkUsage(id, data, scope) {
    const current = await super.findById(id, scope);
    const { total_days: total, used_days: days, used_hours: hours } = { ...current, ...data };
    const dailyHours = (await employeeDetails.find([current.employee_id])).get(current.employee_id).daily_hours;
    if (toTotalHours(days, hours, dailyHours) > total * dailyHours + EPSILON) {
      throw new AppError('INVALID_BALANCE', 'Los días usados no pueden ser más que los días otorgados');
    }
  }

  async checkReferences(data, scope) {
    if (data.employee_id !== undefined && !(await scope.allowsEmployee(data.employee_id))) {
      throw new AppError('INVALID_EMPLOYEE', 'El empleado no existe');
    }
  }

  async describe(entitlement) {
    return (await this.describeAll([entitlement]))[0];
  }

  async describeAll(entitlements) {
    const employees = await employeeDetails.find(entitlements.map((entitlement) => entitlement.employee_id));

    return entitlements.map((entitlement) => {
      const { daily_hours: dailyHours, ...employee } = employees.get(entitlement.employee_id) ?? {
        daily_hours: config.work.defaultDailyHours,
      };
      const used = toTotalHours(entitlement.used_days, entitlement.used_hours, dailyHours);
      return {
        ...entitlement,
        employee_name: employee.employee_name ?? null,
        employee_number: employee.employee_number ?? null,
        department_name: employee.department_name ?? null,
        daily_hours: dailyHours,
        available: splitHours(Math.max(0, entitlement.total_days * dailyHours - used), dailyHours),
      };
    });
  }
}

module.exports = new VacationEntitlementService({
  repository,
  editableFields: EDITABLE_FIELDS,
  notFound: { code: 'VACATION_ENTITLEMENT_NOT_FOUND', message: 'Los días de vacaciones no existen' },
});
