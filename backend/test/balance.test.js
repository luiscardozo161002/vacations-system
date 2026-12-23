require('./env');

const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const createServer = require('../src/server');
const { holidaysOfYear } = require('../src/lib/holidays');
const { openOrNextPeriod } = require('../src/lib/periods');
const db = require('../src/db');
const personalLeaveMigration = require('../src/db/migrations/20261204100000_personal_leave_does_not_discount');

const PASSWORD = 'Vacaciones2026!';
const EMPLOYEE = 1;
const NEW_HIRE = 10;
const VACATION = 5;
const PERSONAL_LEAVE = 1;
const WORK_COMMISSION = 4;

const iso = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const addDays = (date, days) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

const firstMondayFrom = (date) => {
  let day = date;
  while (day.getDay() !== 1) day = addDays(day, 1);
  return day;
};

const isHoliday = (candidate) => holidaysOfYear(candidate.getFullYear()).some((holiday) => holiday.date === iso(candidate));

const firstHolidayFreeMonday = (date) => {
  let day = firstMondayFrom(date);
  while (Array.from({ length: 12 }, (_, offset) => addDays(day, offset)).some(isHoliday)) day = addDays(day, 7);
  return day;
};

const nextWorkday = (date) => {
  let day = date;
  while (day.getDay() === 0 || day.getDay() === 6 || isHoliday(day)) day = addDays(day, 1);
  return day;
};

const monday = firstHolidayFreeMonday(addDays(new Date(), 7));
const MONDAY = iso(monday);
const FRIDAY = iso(addDays(monday, 4));
const SUNDAY = iso(addDays(monday, 6));
const NEXT_FRIDAY = iso(addDays(monday, 11));
const NEXT_MONDAY = iso(addDays(monday, 7));

let server;
const tokens = {};

const login = async (email) => {
  const res = await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password: PASSWORD } });
  return res.result.accessToken;
};

before(async () => {
  server = await createServer();
  await server.initialize();
  tokens.USER = await login('r.jimenez@jo.com.mx');
  tokens.EMPLOYEE = await login('j.perez@jo.com.mx');
});

beforeEach(async () => {
  await db('notices')
    .where({ employee_id: EMPLOYEE })
    .whereIn('status', ['pending', 'approved'])
    .whereBetween('absence_start_date', [MONDAY, NEXT_FRIDAY])
    .update({ status: 'cancelled' });
  await db('vacation_entitlements')
    .where({ employee_id: EMPLOYEE })
    .update({
      period_start: db.raw("CURRENT_DATE - INTERVAL '30 days'"),
      period_end: db.raw("CURRENT_DATE + INTERVAL '300 days'"),
      total_days: 12,
      used_days: 5,
      used_hours: 0,
    });
});

after(async () => {
  await server.stop();
  await db.destroy();
});

const call = (role, method, url, payload) =>
  server.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${tokens[role]}` } });

const vacation = (start, end = start, extra = {}) => ({
  employee_id: EMPLOYEE,
  reason_id: VACATION,
  absence_start_date: start,
  absence_end_date: end,
  ...extra,
});

const usedBalance = () =>
  db('vacation_entitlements').where({ employee_id: EMPLOYEE }).first('used_days', 'used_hours');

describe('POST /notices/preview', () => {
  it('desglosa una semana de vacaciones y el saldo que queda', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(MONDAY, FRIDAY));

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.result.breakdown, { days: 5, hours: 0, rest_days: 0, holidays: 0, daily_hours: 8 });
    assert.deepEqual(res.result.balance.available, { days: 7, hours: 0 });
    assert.deepEqual(res.result.balance.remaining, { days: 2, hours: 0 });
    assert.equal(res.result.error, null);
    assert.equal(res.result.used, undefined);
  });

  it('desglosa horas sueltas', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(MONDAY, MONDAY, {
      absence_start_time: '13:00',
      absence_end_time: '15:00',
    }));

    assert.deepEqual(res.result.breakdown, { days: 0, hours: 2, rest_days: 0, holidays: 0, daily_hours: 8 });
    assert.deepEqual(res.result.balance.remaining, { days: 6, hours: 6 });
  });

  it('devuelve el horario laboral del primer día para elegir las horas', async () => {
    const weekday = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(MONDAY));
    const rest = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(SUNDAY));

    assert.deepEqual(weekday.result.work_hours, { start: '07:00', end: '15:00' });
    assert.equal(rest.result.work_hours, null);
  });

  it('devuelve los días de la semana que cubre el turno para marcar los descansos', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(MONDAY));

    assert.deepEqual(res.result.working_weekdays, [1, 2, 3, 4, 5, 6]);
  });

  it('habilitando el sábado, viernes a lunes consumen 3 días en lugar de 2', async () => {
    const withoutSaturday = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(FRIDAY, NEXT_MONDAY));
    const withSaturday = await call(
      'EMPLOYEE',
      'POST',
      '/notices/preview',
      vacation(FRIDAY, NEXT_MONDAY, { include_saturday: true })
    );

    assert.equal(withSaturday.result.breakdown.days, 3);
    assert.deepEqual(withoutSaturday.result.breakdown, { days: 2, hours: 0, rest_days: 2, holidays: 0, daily_hours: 8 });
  });

  it('habilitando sábado y domingo, viernes a lunes consumen 4 días', async () => {
    const res = await call(
      'EMPLOYEE',
      'POST',
      '/notices/preview',
      vacation(FRIDAY, NEXT_MONDAY, { include_saturday: true, include_sunday: true })
    );

    assert.deepEqual(res.result.breakdown, { days: 4, hours: 0, rest_days: 0, holidays: 0, daily_hours: 8 });
  });

  it('un domingo habilitado deja pedir horas ese día con el horario del turno', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices/preview', {
      ...vacation(SUNDAY),
      include_sunday: true,
      absence_start_time: '09:00',
      absence_end_time: '11:00',
    });

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.result.work_hours, { start: '07:00', end: '15:00' });
    assert.deepEqual(res.result.breakdown, { days: 0, hours: 2, rest_days: 0, holidays: 0, daily_hours: 8 });
  });

  it('un motivo que no descuenta igual muestra el saldo, lo usado y lo disponible', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices/preview', { ...vacation(MONDAY), reason_id: WORK_COMMISSION });

    assert.equal(res.result.affects_balance, false);
    assert.deepEqual(res.result.balance.used, { days: 5, hours: 0 });
    assert.deepEqual(res.result.balance.available, { days: 7, hours: 0 });
    assert.deepEqual(res.result.balance.remaining, { days: 7, hours: 0 });
  });

  it('el saldo trae lo usado en días y horas y lo que quedaría', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(MONDAY, MONDAY, {
      absence_start_time: '13:00',
      absence_end_time: '15:00',
    }));

    assert.deepEqual(res.result.balance.used, { days: 5, hours: 0 });
    assert.deepEqual(res.result.balance.available, { days: 7, hours: 0 });
    assert.deepEqual(res.result.balance.remaining, { days: 6, hours: 6 });
  });

  it('las horas ya tomadas ese día salen como ocupadas y no se pueden volver a pedir', async () => {
    const hours = (from, to) => vacation(MONDAY, MONDAY, { absence_start_time: from, absence_end_time: to });

    const first = await call('EMPLOYEE', 'POST', '/notices', hours('07:00', '12:00'));
    const busy = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(MONDAY));
    const overlapping = await call('EMPLOYEE', 'POST', '/notices', hours('11:00', '13:00'));
    const adjacent = await call('EMPLOYEE', 'POST', '/notices', hours('12:00', '14:00'));
    const ignoring = await call('EMPLOYEE', 'POST', '/notices/preview', {
      ...vacation(MONDAY),
      ignore_notice_id: first.result.notice_id,
    });

    assert.equal(first.statusCode, 201);
    assert.deepEqual(busy.result.busy_hours, [{ start: '07:00', end: '12:00' }]);
    assert.equal(overlapping.statusCode, 409);
    assert.equal(overlapping.result.error.code, 'HOURS_OVERLAP');
    assert.equal(adjacent.statusCode, 201);
    assert.deepEqual(ignoring.result.busy_hours, [{ start: '12:00', end: '14:00' }]);
  });

  it('un día completo ya pedido deja el día ocupado', async () => {
    await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY));
    const res = await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY, MONDAY, {
      absence_start_time: '13:00',
      absence_end_time: '14:00',
    }));

    assert.equal(res.statusCode, 409);
    assert.equal(res.result.error.code, 'HOURS_OVERLAP');
  });

  it('avisa cuando excede el saldo sin rechazar la vista previa', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices/preview', vacation(MONDAY, NEXT_FRIDAY));

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.breakdown.days, 10);
    assert.deepEqual(res.result.error, {
      code: 'INSUFFICIENT_BALANCE',
      message: 'Excede los días de vacaciones disponibles: 7 días',
    });
  });
});

describe('Reglas al crear', () => {
  it('rechaza vacaciones que exceden el saldo', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY, NEXT_FRIDAY));

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'INSUFFICIENT_BALANCE');
  });

  it('quien aún no cumple su primer año no puede pedir vacaciones y se le dice cuándo se abren', async () => {
    const { start_date: hired } = await db('employees').where({ employee_id: NEW_HIRE }).first('start_date');
    const opening = openOrNextPeriod(hired, hired).start.split('-').reverse().join('/');

    const res = await call('USER', 'POST', '/notices', { ...vacation(MONDAY), employee_id: NEW_HIRE });

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'NO_ACTIVE_PERIOD');
    assert.ok(res.result.error.message.endsWith(`la apertura de las vacaciones es el ${opening}`));
  });

  it('con el periodo vencido un permiso que no es vacaciones sí se puede registrar', async () => {
    await db('vacation_entitlements').where({ employee_id: EMPLOYEE }).update({ status: 'inactive' });

    const res = await call('EMPLOYEE', 'POST', '/notices', { ...vacation(MONDAY), reason_id: WORK_COMMISSION });
    await db('vacation_entitlements').where({ employee_id: EMPLOYEE }).update({ status: 'active' });

    assert.equal(res.statusCode, 201);
  });

  it('rechaza fechas fuera del periodo vigente', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices', vacation(iso(nextWorkday(addDays(new Date(), 400)))));

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'OUTSIDE_PERIOD');
  });

  it('rechaza pedir solo un festivo, para cualquier rol', async () => {
    const holiday = holidaysOfYear(new Date().getFullYear() + 1).find((day) => day.name === 'Día de la Revolución').date;
    const res = await call('USER', 'POST', '/notices', { ...vacation(holiday), reason_id: WORK_COMMISSION });

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'MANDATORY_REST_DAY');
    assert.equal(res.result.error.message, 'Ese día no se puede porque es descanso obligatorio por la Ley Federal del Trabajo');
  });

  it('rechaza una ausencia que solo cae en días de descanso', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices', { ...vacation(SUNDAY), reason_id: WORK_COMMISSION });

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'NO_WORKING_DAYS');
  });

  it('guarda los días y horas que consume la solicitud', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY, MONDAY, {
      absence_start_time: '09:00',
      absence_end_time: '12:30',
    }));

    assert.equal(res.result.days_taken, 0);
    assert.equal(res.result.hours_taken, 3.5);
  });

  it('guarda los días de fin de semana habilitados y los cuenta', async () => {
    const res = await call(
      'EMPLOYEE',
      'POST',
      '/notices',
      vacation(FRIDAY, NEXT_MONDAY, { include_saturday: true, include_sunday: true })
    );

    assert.equal(res.statusCode, 201);
    assert.equal(res.result.include_saturday, true);
    assert.equal(res.result.include_sunday, true);
    assert.equal(res.result.days_taken, 4);
  });

  it('por omisión el sábado y el domingo no se cuentan', async () => {
    const res = await call('EMPLOYEE', 'POST', '/notices', vacation(FRIDAY, NEXT_MONDAY));

    assert.equal(res.result.include_saturday, false);
    assert.equal(res.result.include_sunday, false);
    assert.equal(res.result.days_taken, 2);
  });
});

describe('Descuento y devolución', () => {
  it('la solicitud pendiente no descuenta; al aprobarla sí', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 0 });

    const approved = await call('USER', 'POST', `/notices/${request.notice_id}/approve`);

    assert.equal(approved.statusCode, 200);
    assert.ok(approved.result.entitlement_id);
    assert.deepEqual(await usedBalance(), { used_days: 6, used_hours: 0 });
  });

  it('cancelar una aprobada devuelve el saldo', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY, FRIDAY))).result;
    await call('USER', 'POST', `/notices/${request.notice_id}/approve`);
    assert.deepEqual(await usedBalance(), { used_days: 10, used_hours: 0 });

    await call('USER', 'POST', `/notices/${request.notice_id}/cancel`);
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 0 });
  });

  it('el aviso de vacaciones que registra RH descuenta al momento y las horas se juntan en días', async () => {
    const hours = (from, to) => vacation(MONDAY, MONDAY, { absence_start_time: from, absence_end_time: to });

    const first = await call('USER', 'POST', '/notices', hours('07:00', '12:00'));
    assert.equal(first.result.status, 'approved');
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 5 });

    await call('USER', 'POST', '/notices', hours('12:00', '15:00'));
    assert.deepEqual(await usedBalance(), { used_days: 6, used_hours: 0 });

    await call('USER', 'POST', `/notices/${first.result.notice_id}/cancel`);
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 3 });
  });

  it('el saldo y la solicitud traen nombres y lo disponible real con horas', async () => {
    const created = await call('USER', 'POST', '/notices', vacation(MONDAY, MONDAY, {
      absence_start_time: '13:00',
      absence_end_time: '15:00',
    }));
    assert.equal(created.result.employee_name, 'Juan Perez Lopez');
    assert.equal(created.result.reason_description, 'Vacaciones');
    assert.equal(created.result.department_name, 'Explotacion');

    const balances = await call('EMPLOYEE', 'GET', '/vacation-entitlements');
    const balance = balances.result.data[0];

    assert.equal(balance.employee_name, 'Juan Perez Lopez');
    assert.equal(balance.daily_hours, 8);
    assert.deepEqual(balance.available, { days: 6, hours: 6 });
    assert.equal(balance.remaining_days, undefined);
  });

  it('un permiso que no es vacaciones no toca el saldo', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', { ...vacation(MONDAY), reason_id: WORK_COMMISSION })).result;
    await call('USER', 'POST', `/notices/${request.notice_id}/approve`);

    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 0 });
  });

  it('unas horas de vacaciones descuentan del saldo y dejan las horas que sobran del día', async () => {
    const created = await call('USER', 'POST', '/notices', vacation(MONDAY, MONDAY, {
      absence_start_time: '07:00',
      absence_end_time: '11:00',
    }));

    assert.equal(created.result.status, 'approved');
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 4 });

    const balance = (await call('EMPLOYEE', 'GET', '/vacation-entitlements')).result.data[0];
    assert.deepEqual(balance.available, { days: 6, hours: 4 });
  });

  it('un permiso personal no descuenta del saldo', async () => {
    const created = await call('USER', 'POST', '/notices', vacation(MONDAY, MONDAY, {
      reason_id: PERSONAL_LEAVE,
      absence_start_time: '07:00',
      absence_end_time: '11:00',
    }));

    assert.equal(created.result.status, 'approved');
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 0 });
  });

  it('la migración que quita el descuento al permiso personal devuelve lo ya descontado', async () => {
    await db('reasons').where('reason_id', PERSONAL_LEAVE).update({ affects_vacation_balance: true });
    await call('USER', 'POST', '/notices', vacation(MONDAY, MONDAY, {
      reason_id: PERSONAL_LEAVE,
      absence_start_time: '07:00',
      absence_end_time: '11:00',
    }));
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 4 });

    await personalLeaveMigration.up(db);

    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 0 });
    assert.equal((await db('reasons').where('reason_id', PERSONAL_LEAVE).first()).affects_vacation_balance, false);
  });

  it('aprobar espera a otra operación sobre el mismo saldo y usa el saldo actualizado', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY, iso(addDays(monday, 3))))).result;

    const trx = await db.transaction();
    await trx('vacation_entitlements').where({ employee_id: EMPLOYEE }).forUpdate().first();
    const approval = call('USER', 'POST', `/notices/${request.notice_id}/approve`);
    await wait(300);
    await trx('vacation_entitlements').where({ employee_id: EMPLOYEE }).update({ used_days: 11 });
    await trx.commit();

    const res = await approval;
    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'INSUFFICIENT_BALANCE');
    assert.deepEqual(await usedBalance(), { used_days: 11, used_hours: 0 });
  });
});

describe('Edición', () => {
  it('cambiar las fechas de una pendiente recalcula lo que consume', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    const res = await call('USER', 'PATCH', `/notices/${request.notice_id}`, { absence_end_date: FRIDAY });

    assert.equal(res.result.days_taken, 5);
  });

  it('una aprobada cambia de fechas y su saldo se devuelve y se vuelve a descontar', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    await call('USER', 'POST', `/notices/${request.notice_id}/approve`);
    assert.deepEqual(await usedBalance(), { used_days: 6, used_hours: 0 });

    const longer = await call('USER', 'PATCH', `/notices/${request.notice_id}`, { absence_end_date: FRIDAY });
    assert.equal(longer.statusCode, 200);
    assert.equal(longer.result.days_taken, 5);
    assert.equal(longer.result.status, 'approved');
    assert.deepEqual(await usedBalance(), { used_days: 10, used_hours: 0 });

    const shorter = await call('USER', 'PATCH', `/notices/${request.notice_id}`, { absence_end_date: MONDAY });
    assert.equal(shorter.result.days_taken, 1);
    assert.deepEqual(await usedBalance(), { used_days: 6, used_hours: 0 });
  });

  it('la vista previa de editar una aprobada no cuenta sus propios días contra el saldo', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    await call('USER', 'POST', `/notices/${request.notice_id}/approve`);
    const edited = vacation(MONDAY, FRIDAY);

    const plain = await call('USER', 'POST', '/notices/preview', edited);
    const ignoring = await call('USER', 'POST', '/notices/preview', { ...edited, ignore_notice_id: request.notice_id });

    assert.deepEqual(plain.result.balance.available, { days: 6, hours: 0 });
    assert.deepEqual(ignoring.result.balance.used, { days: 5, hours: 0 });
    assert.deepEqual(ignoring.result.balance.available, { days: 7, hours: 0 });
    assert.deepEqual(ignoring.result.balance.remaining, { days: 2, hours: 0 });
    assert.deepEqual(await usedBalance(), { used_days: 6, used_hours: 0 });
  });

  it('una aprobada que ya no cabe en el saldo se queda como estaba', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    await call('USER', 'POST', `/notices/${request.notice_id}/approve`);

    const res = await call('USER', 'PATCH', `/notices/${request.notice_id}`, { absence_end_date: NEXT_FRIDAY });

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'INSUFFICIENT_BALANCE');
    assert.deepEqual(await usedBalance(), { used_days: 6, used_hours: 0 });
    assert.equal((await db('notices').where('notice_id', request.notice_id).first()).days_taken, 1);
  });

  it('cambiar el trabajador de una aprobada devuelve el saldo del anterior y descuenta el del nuevo', async () => {
    const COWORKER = 2;
    const coworkerBalance = () => db('vacation_entitlements').where({ employee_id: COWORKER }).first('used_days', 'used_hours');
    await db('notices').where({ employee_id: COWORKER }).whereBetween('absence_start_date', [MONDAY, NEXT_FRIDAY]).update({ status: 'cancelled' });
    await db('vacation_entitlements')
      .where({ employee_id: COWORKER })
      .update({
        period_start: db.raw("CURRENT_DATE - INTERVAL '30 days'"),
        period_end: db.raw("CURRENT_DATE + INTERVAL '300 days'"),
        total_days: 12,
        used_days: 2,
        used_hours: 0,
      });
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    await call('USER', 'POST', `/notices/${request.notice_id}/approve`);
    assert.deepEqual(await usedBalance(), { used_days: 6, used_hours: 0 });

    const res = await call('USER', 'PATCH', `/notices/${request.notice_id}`, { employee_id: COWORKER });

    assert.equal(res.statusCode, 200);
    assert.equal(res.result.employee_id, COWORKER);
    assert.deepEqual(await usedBalance(), { used_days: 5, used_hours: 0 });
    assert.deepEqual(await coworkerBalance(), { used_days: 3, used_hours: 0 });
  });

  it('RH no pasa un aviso a un trabajador de otra sede', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    const res = await call('USER', 'PATCH', `/notices/${request.notice_id}`, { employee_id: 6 });

    assert.equal(res.statusCode, 422);
    assert.equal(res.result.error.code, 'INVALID_EMPLOYEE');
    assert.equal((await db('notices').where('notice_id', request.notice_id).first()).employee_id, EMPLOYEE);
  });

  it('una cancelada ya no cambia de fechas', async () => {
    const request = (await call('EMPLOYEE', 'POST', '/notices', vacation(MONDAY))).result;
    await call('USER', 'POST', `/notices/${request.notice_id}/cancel`);
    const res = await call('USER', 'PATCH', `/notices/${request.notice_id}`, { absence_end_date: FRIDAY });

    assert.equal(res.statusCode, 409);
    assert.equal(res.result.error.code, 'NOTICE_LOCKED');
  });
});
