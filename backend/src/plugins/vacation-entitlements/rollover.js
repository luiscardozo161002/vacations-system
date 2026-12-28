const db = require('../../db');
const config = require('../../config');
const DataScope = require('../../lib/data-scope');
const { addDays, currentPeriod } = require('../../lib/periods');
const employeeDetails = require('../../lib/employee-details');
const { EPSILON, describe: describeTime, splitHours, toTotalHours } = require('../../lib/balance');
const entitlements = require('./service');
const expirationReminder = require('./expiration-reminder');
const openingNotice = require('./opening-notice');

const SYSTEM_SCOPE = new DataScope({ role: config.roles.global, branchIds: [], employeeId: 0 });

class VacationRollover {
  constructor(entitlements) {
    this.entitlements = entitlements;
  }

  async today() {
    return (await db.first(db.raw("to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today"))).today;
  }

  async advancedDaysUsed(employeeId, periodStart, newTotalDays) {
    const previous = await db('vacation_entitlements')
      .where({ employee_id: employeeId, period_end: addDays(periodStart, -1) })
      .where('advanced_days', '>', 0)
      .first('total_days', 'advanced_days', 'used_days', 'used_hours');
    if (!previous) return { days: 0, hours: 0 };

    const { daily_hours: dailyHours } = (await employeeDetails.find([employeeId])).get(employeeId);
    const usedBeyondOwnDays =
      toTotalHours(previous.used_days, previous.used_hours, dailyHours) - (previous.total_days - previous.advanced_days) * dailyHours;
    const carried = Math.min(Math.max(0, usedBeyondOwnDays), previous.advanced_days * dailyHours, newTotalDays * dailyHours);
    return splitHours(carried, dailyHours);
  }

  cancelOldPendingRequests(employeeId, periodStart) {
    return db('notices')
      .where({ employee_id: employeeId, kind: 'request', status: 'pending' })
      .whereIn('reason_id', db('reasons').where('affects_vacation_balance', true).select('reason_id'))
      .where('absence_start_date', '<', periodStart)
      .update({ status: 'cancelled' });
  }

  async openPeriod(employee, period, announce) {
    const year = Number(period.start.slice(0, 4));
    const existing = await db('vacation_entitlements')
      .where({ employee_id: employee.employee_id, period_start: period.start })
      .first('entitlement_id');
    if (existing) return { entitlementId: existing.entitlement_id, created: false };

    const rule = await this.entitlements.repository.findRule(period.yearsOfService, year);
    if (!rule) return { skipped: `No hay regla para ${period.yearsOfService} años de antigüedad` };

    const advanced = await this.advancedDaysUsed(employee.employee_id, period.start, rule.vacation_days);
    const [row] = await db('vacation_entitlements')
      .insert({
        employee_id: employee.employee_id,
        period_year: year,
        years_of_service: period.yearsOfService,
        rule_id: rule.rule_id,
        total_days: rule.vacation_days,
        used_days: advanced.days,
        used_hours: advanced.hours,
        period_start: period.start,
        period_end: period.end,
      })
      .returning('entitlement_id');

    if (announce) await openingNotice.announce(employee, period, `${rule.vacation_days} días`);
    return { entitlementId: row.entitlement_id, created: true };
  }

  async remindExpiration(employee, period, entitlementId, date) {
    if (date < period.reminderFrom) return false;

    const entitlement = await this.entitlements.findById(entitlementId, SYSTEM_SCOPE);
    const { daily_hours: dailyHours } = entitlement;
    const ownHoursLeft =
      (entitlement.total_days - entitlement.advanced_days) * dailyHours -
      toTotalHours(entitlement.used_days, entitlement.used_hours, dailyHours);
    if (ownHoursLeft <= EPSILON) return false;

    return expirationReminder.remind(employee, { left: describeTime(splitHours(ownHoursLeft, dailyHours)), end: period.end });
  }

  findActiveEmployees(employeeId) {
    return db('employees as e')
      .leftJoin('users as u', (join) => join.on('u.employee_id', 'e.employee_id').andOnVal('u.status', '<>', 'inactive'))
      .where('e.status', 'active')
      .modify((query) => employeeId && query.where('e.employee_id', employeeId))
      .orderBy('e.employee_id')
      .select('e.employee_id', 'e.employee_name', 'e.start_date', 'u.user_id', 'u.email');
  }

  async openFor(employeeId) {
    const [employee] = await this.findActiveEmployees(employeeId);
    if (employee) await this.processEmployee(employee, await this.today(), { cancelled_requests: 0, created: 0, reminders: 0 }, false);
  }

  async processEmployee(employee, day, summary, announce = true) {
    const period = currentPeriod(employee.start_date, day);
    if (!period) return null;

    summary.cancelled_requests += await this.cancelOldPendingRequests(employee.employee_id, period.start);

    const opened = await this.openPeriod(employee, period, announce);
    if (opened.skipped) return opened.skipped;

    if (opened.created) summary.created += 1;
    if (await this.remindExpiration(employee, period, opened.entitlementId, day)) summary.reminders += 1;
    return null;
  }

  async run(date) {
    const day = date ?? (await this.today());
    const summary = { date: day, created: 0, expired: 0, cancelled_requests: 0, reminders: 0, skipped: [] };

    summary.expired = await db('vacation_entitlements')
      .where('status', 'active')
      .where('period_end', '<', day)
      .update({ status: 'inactive' });

    for (const employee of await this.findActiveEmployees()) {
      let skipReason;
      try {
        skipReason = await this.processEmployee(employee, day, summary);
      } catch (err) {
        skipReason = `Error al procesar: ${err.message}`;
      }
      if (skipReason) summary.skipped.push({ employee_id: employee.employee_id, reason: skipReason });
    }

    return summary;
  }
}

module.exports = new VacationRollover(entitlements);
