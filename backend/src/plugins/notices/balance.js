const { AppError } = require('../../lib/app-error');
const {
  DEFAULT_SCHEDULE,
  computeRequestBreakdown,
  shiftDailyHours,
  withWeekend,
  workHoursOn,
  workingWeekdays,
} = require('../../lib/request-breakdown');
const { EPSILON, toTotalHours, splitHours, describe } = require('../../lib/balance');
const { holidaysBetween } = require('../../lib/holidays');
const { openOrNextPeriod } = require('../../lib/periods');

class NoticeBalance {
  findEmployee(trx, employeeId) {
    return trx('employees')
      .where('employee_id', employeeId)
      .first(
        'employee_id',
        'shift_id',
        trx.raw("to_char(start_date, 'YYYY-MM-DD') AS start_date"),
        trx.raw("to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today")
      );
  }

  async findSchedule(trx, shiftId) {
    if (!shiftId) return DEFAULT_SCHEDULE;
    return trx('shift_schedules')
      .where('shift_id', shiftId)
      .select('day_of_week', 'is_working_day', 'check_in_time', 'check_out_time');
  }

  findReason(trx, reasonId) {
    return trx('reasons').where('reason_id', reasonId).first('affects_vacation_balance');
  }

  findOpenEntitlement(trx, employeeId, lock) {
    const query = trx('vacation_entitlements')
      .where({ employee_id: employeeId, status: 'active' })
      .where('period_start', '<=', trx.raw('CURRENT_DATE'))
      .where('period_end', '>=', trx.raw('CURRENT_DATE'))
      .first();
    return lock ? query.forUpdate() : query;
  }

  hasInvalidRange(request) {
    if (request.absence_end_date < request.absence_start_date) return true;
    const sameDay = request.absence_end_date === request.absence_start_date;
    return sameDay && request.absence_start_time && request.absence_end_time
      ? request.absence_end_time <= request.absence_start_time
      : false;
  }

  hoursProblem(request) {
    const { absence_start_date: start, absence_end_date: end, absence_start_time: from, absence_end_time: to } = request;
    if (Boolean(from) !== Boolean(to)) {
      return this.problem('INCOMPLETE_HOURS', 'Escribe la hora de inicio y la de fin, o quita las dos');
    }
    if (from && start !== end) {
      return this.problem('HOURS_NEED_SINGLE_DAY', 'Las horas solo se pueden pedir dentro de un mismo día');
    }
    return null;
  }

  async overlapProblem(trx, request, ignoreNoticeId) {
    const { absence_start_date: start, absence_end_date: end, absence_start_time: from, absence_end_time: to } = request;
    if (from && to && start === end) return null;

    const query = trx('notices')
      .where('employee_id', request.employee_id)
      .whereIn('status', ['pending', 'approved'])
      .where('absence_start_date', '<=', end)
      .where('absence_end_date', '>=', start);
    if (ignoreNoticeId) query.whereNot('notice_id', ignoreNoticeId);

    const clash = await query.first('absence_start_date', 'absence_end_date');
    if (!clash) return null;
    const when =
      clash.absence_start_date === clash.absence_end_date
        ? `el ${clash.absence_start_date}`
        : `del ${clash.absence_start_date} al ${clash.absence_end_date}`;
    return this.problem('DATES_OVERLAP', `Ya hay una solicitud ${when} que se cruza con esas fechas`);
  }

  problem(code, message) {
    return { code, message };
  }

  balanceProblem(employee, entitlement, request, requested, available, dailyHours) {
    if (!entitlement) {
      const opening = openOrNextPeriod(employee.start_date, employee.today).start;
      return this.problem(
        'NO_ACTIVE_PERIOD',
        `Aún no hay días de vacaciones disponibles: la apertura de las vacaciones es el ${opening.split('-').reverse().join('/')}`
      );
    }
    if (request.absence_start_date < entitlement.period_start || request.absence_end_date > entitlement.period_end) {
      return this.problem(
        'OUTSIDE_PERIOD',
        `Las fechas deben caer dentro del periodo vigente, del ${entitlement.period_start} al ${entitlement.period_end}`
      );
    }
    if (requested > available + EPSILON) {
      return this.problem(
        'INSUFFICIENT_BALANCE',
        `Excede los días de vacaciones disponibles: ${describe(splitHours(available, dailyHours))}`
      );
    }
    return null;
  }

  async evaluate(trx, request, { lock = false } = {}) {
    const employee = await this.findEmployee(trx, request.employee_id);
    if (!employee) throw new AppError('INVALID_EMPLOYEE', 'El empleado no existe');

    const reason = await this.findReason(trx, request.reason_id);
    if (!reason) throw new AppError('INVALID_REASON', 'El motivo no existe');

    const schedule = await this.findSchedule(trx, employee.shift_id);
    const dailyHours = shiftDailyHours(schedule);

    const rangeProblem = this.hasInvalidRange(request)
      ? this.problem('INVALID_RANGE', 'El final de la ausencia debe ser posterior al inicio')
      : this.hoursProblem(request);
    if (rangeProblem) {
      return { breakdown: null, affects_balance: reason.affects_vacation_balance, balance: null, error: rangeProblem };
    }

    const result = computeRequestBreakdown({
      schedule: withWeekend(schedule, request),
      startDate: request.absence_start_date,
      endDate: request.absence_end_date,
      startTime: request.absence_start_time,
      endTime: request.absence_end_time,
      holidays: holidaysBetween(request.absence_start_date, request.absence_end_date).map((holiday) => holiday.date),
    });
    const breakdown = {
      days: result.fullDays,
      hours: result.partialHours,
      rest_days: result.restDays,
      holidays: result.holidayDays,
      daily_hours: dailyHours,
    };
    const requested = toTotalHours(breakdown.days, breakdown.hours, dailyHours);

    if (requested <= 0) {
      return {
        breakdown,
        affects_balance: reason.affects_vacation_balance,
        balance: null,
        error: result.holidayDays
          ? this.problem(
              'MANDATORY_REST_DAY',
              'Ese día no se puede porque es descanso obligatorio por la Ley Federal del Trabajo'
            )
          : this.problem('NO_WORKING_DAYS', 'Las fechas elegidas caen en días de descanso del turno'),
      };
    }

    const entitlement = await this.findOpenEntitlement(trx, request.employee_id, lock);

    if (!reason.affects_vacation_balance) {
      return { breakdown, affects_balance: false, balance: this.summary(entitlement, dailyHours, 0), error: null };
    }

    const available = this.availableHours(entitlement, dailyHours);
    const error = this.balanceProblem(employee, entitlement, request, requested, available, dailyHours);

    return {
      breakdown,
      affects_balance: true,
      balance: this.summary(entitlement, dailyHours, requested),
      error,
      used: entitlement ? { entitlement, requested, dailyHours } : null,
    };
  }

  availableHours(entitlement, dailyHours) {
    if (!entitlement) return 0;
    return (
      entitlement.total_days * dailyHours - toTotalHours(entitlement.used_days, entitlement.used_hours, dailyHours)
    );
  }

  summary(entitlement, dailyHours, requested) {
    if (!entitlement) return null;
    const available = this.availableHours(entitlement, dailyHours);
    return {
      entitlement_id: entitlement.entitlement_id,
      period_start: entitlement.period_start,
      period_end: entitlement.period_end,
      total_days: entitlement.total_days,
      advanced_days: entitlement.advanced_days,
      used: { days: entitlement.used_days, hours: Number(entitlement.used_hours) },
      available: splitHours(available, dailyHours),
      remaining: splitHours(Math.max(0, available - requested), dailyHours),
    };
  }

  async busyHours(trx, employeeId, date, workHours, ignoreNoticeId) {
    if (!workHours) return [];
    const query = trx('notices')
      .where('employee_id', employeeId)
      .whereIn('status', ['pending', 'approved'])
      .where('absence_start_date', '<=', date)
      .where('absence_end_date', '>=', date);
    if (ignoreNoticeId) query.whereNot('notice_id', ignoreNoticeId);

    return (await query.select('absence_start_date', 'absence_end_date', 'absence_start_time', 'absence_end_time')).map((row) => ({
      start: date === row.absence_start_date && row.absence_start_time ? row.absence_start_time.slice(0, 5) : workHours.start,
      end: date === row.absence_end_date && row.absence_end_time ? row.absence_end_time.slice(0, 5) : workHours.end,
    }));
  }

  async assertHoursFree(trx, request, ignoreNoticeId) {
    const { absence_start_date: date, absence_start_time: start, absence_end_time: end } = request;
    if (!start || !end || date !== request.absence_end_date) return;

    const employee = await this.findEmployee(trx, request.employee_id);
    const schedule = await this.findSchedule(trx, employee.shift_id);
    const workHours = workHoursOn({
      schedule: withWeekend(schedule, request),
      date,
      holidays: holidaysBetween(date, date).map((holiday) => holiday.date),
    });
    const requested = { start: start.slice(0, 5), end: end.slice(0, 5) };
    const overlaps = (await this.busyHours(trx, request.employee_id, date, workHours, ignoreNoticeId)).some(
      (busy) => requested.start < busy.end && requested.end > busy.start
    );
    if (overlaps) throw new AppError('HOURS_OVERLAP', 'Ese horario ya está cubierto por otro aviso de ese día');
  }

  async shiftInfo(trx, request, ignoreNoticeId) {
    const employee = await this.findEmployee(trx, request.employee_id);
    const schedule = await this.findSchedule(trx, employee.shift_id);
    const date = request.absence_start_date;
    const workHours = workHoursOn({
      schedule: withWeekend(schedule, request),
      date,
      holidays: holidaysBetween(date, date).map((holiday) => holiday.date),
    });
    return {
      work_hours: workHours,
      busy_hours: await this.busyHours(trx, request.employee_id, date, workHours, ignoreNoticeId),
      working_weekdays: workingWeekdays(schedule),
    };
  }

  assertValid(evaluation) {
    if (evaluation.error) throw new AppError(evaluation.error.code, evaluation.error.message);
  }

  toResponse({ used: _used, ...evaluation }) {
    return evaluation;
  }

  async discount(trx, evaluation) {
    if (!evaluation.affects_balance) return null;

    const { entitlement, requested, dailyHours } = evaluation.used;
    const used = splitHours(
      toTotalHours(entitlement.used_days, entitlement.used_hours, dailyHours) + requested,
      dailyHours
    );
    await trx('vacation_entitlements')
      .where('entitlement_id', entitlement.entitlement_id)
      .update({ used_days: used.days, used_hours: used.hours });
    return entitlement.entitlement_id;
  }

  async refund(trx, notice) {
    if (!notice.entitlement_id) return;

    const entitlement = await trx('vacation_entitlements')
      .where('entitlement_id', notice.entitlement_id)
      .forUpdate()
      .first();
    const employee = await this.findEmployee(trx, notice.employee_id);
    const dailyHours = shiftDailyHours(await this.findSchedule(trx, employee.shift_id));
    const remainingUsed =
      toTotalHours(entitlement.used_days, entitlement.used_hours, dailyHours) -
      toTotalHours(notice.days_taken, notice.hours_taken, dailyHours);
    const used = splitHours(Math.max(0, remainingUsed), dailyHours);

    await trx('vacation_entitlements')
      .where('entitlement_id', entitlement.entitlement_id)
      .update({ used_days: used.days, used_hours: used.hours });
  }
}

module.exports = new NoticeBalance();
