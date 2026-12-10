require('./env');

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/db');
const { importNotices, importNoticesOnce } = require('../src/db/notices-data');

const ROLLBACK = Symbol('rollback');
const CARLOS = { id: 3, number: '0003' };
const RH_USER_ID = 2;
const DAILY_HOURS = 8;
const DAY_MS = 86400000;

const inRolledBackTransaction = async (work) => {
  try {
    await db.transaction(async (trx) => {
      await work(trx);
      throw ROLLBACK;
    });
  } catch (err) {
    if (err !== ROLLBACK) throw err;
  }
};

const daysFromToday = (days) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

const notice = (extra) => ({
  employee_number: CARLOS.number,
  reason: 'Vacaciones',
  notice_date: daysFromToday(-3),
  start_date: daysFromToday(-2),
  end_date: daysFromToday(-2),
  approved: true,
  days: 1,
  hours: 0,
  remarks: null,
  ...extra,
});

after(() => db.destroy());

describe('Carga de avisos desde el archivo de semilla', () => {
  it('solo crea avisos de empleados registrados y no crea empleados nuevos', () =>
    inRolledBackTransaction(async (trx) => {
      const employeesBefore = await trx('employees').count('* as total').first();
      const noticesBefore = await trx('notices').count('* as total').first();

      const result = await importNotices(trx, [notice(), notice({ employee_number: '9999' })]);

      assert.deepEqual(result, { imported: 1, skipped: 1 });
      assert.equal((await trx('employees').count('* as total').first()).total, employeesBefore.total);
      assert.equal(Number((await trx('notices').count('* as total').first()).total) - Number(noticesBefore.total), 1);
    }));

  it('guarda cada aviso como registrado por Recursos Humanos, aprobado o cancelado', () =>
    inRolledBackTransaction(async (trx) => {
      await importNotices(trx, [
        notice({ remarks: 'APROBADO' }),
        notice({ remarks: 'NO APROBADO', approved: false }),
      ]);

      const saved = await trx('notices').where({ employee_id: CARLOS.id }).whereIn('remarks', ['APROBADO', 'NO APROBADO']).orderBy('remarks');
      assert.deepEqual(saved.map((row) => [row.remarks, row.kind, row.status]), [
        ['APROBADO', 'notice', 'approved'],
        ['NO APROBADO', 'notice', 'cancelled'],
      ]);
      assert.equal(saved[0].approved_at !== null, true);
      assert.equal(saved[1].approved_at, null);
    }));

  it('los registra a nombre de quien tiene a cargo la sede del empleado', () =>
    inRolledBackTransaction(async (trx) => {
      await importNotices(trx, [notice({ remarks: 'APROBADO' }), notice({ remarks: 'NO APROBADO', approved: false })]);

      const saved = await trx('notices').where({ employee_id: CARLOS.id }).whereIn('remarks', ['APROBADO', 'NO APROBADO']).orderBy('remarks');
      assert.deepEqual(saved.map((row) => [row.created_by, row.approved_by]), [
        [RH_USER_ID, RH_USER_ID],
        [RH_USER_ID, null],
      ]);
    }));

  it('descuenta del periodo vigente solo las vacaciones aprobadas que caen en él', () =>
    inRolledBackTransaction(async (trx) => {
      await trx('notices').where({ employee_id: CARLOS.id }).update({ entitlement_id: null });
      await trx('vacation_entitlements').where({ employee_id: CARLOS.id }).update({ used_days: 0, used_hours: 0 });

      await importNotices(trx, [
        notice({ days: 3, remarks: 'TRES' }),
        notice({ days: 2, remarks: 'DOS', start_date: daysFromToday(-1), end_date: daysFromToday(-1) }),
        notice({ days: 4, remarks: 'NO APROBADO', approved: false }),
        notice({ days: 1, hours: 2, remarks: 'PERMISO', reason: 'Permiso Personal' }),
        notice({ days: 5, remarks: 'VIEJO', start_date: daysFromToday(-800), end_date: daysFromToday(-796), notice_date: daysFromToday(-801) }),
      ]);

      const entitlement = await trx('vacation_entitlements').where({ employee_id: CARLOS.id, status: 'active' }).first();
      const byRemark = Object.fromEntries((await trx('notices').where({ employee_id: CARLOS.id })).map((row) => [row.remarks, row.entitlement_id]));

      assert.equal(entitlement.used_days, 5);
      assert.equal(Number(entitlement.used_hours), 0);
      assert.equal(byRemark.TRES, entitlement.entitlement_id);
      assert.equal(byRemark.DOS, entitlement.entitlement_id);
      assert.equal(byRemark['NO APROBADO'], null);
      assert.equal(byRemark.PERMISO, null);
      assert.equal(byRemark.VIEJO, null);
    }));

  it('toma como saldo lo que dice la última observación del periodo, en días y horas', () =>
    inRolledBackTransaction(async (trx) => {
      await trx('notices').where({ employee_id: CARLOS.id }).update({ entitlement_id: null });

      await importNotices(trx, [
        notice({ remarks: 'RESTAN 9 DIAS', notice_date: daysFromToday(-5), remaining_days: 9, remaining_hours: 0 }),
        notice({ remarks: 'RESTAN 7 DIAS CON 3 HORAS', remaining_days: 7, remaining_hours: 3 }),
        notice({ remarks: 'VIEJO', notice_date: daysFromToday(-801), start_date: daysFromToday(-800), end_date: daysFromToday(-800), remaining_days: 0, remaining_hours: 0 }),
      ]);

      const entitlement = await trx('vacation_entitlements').where({ employee_id: CARLOS.id, status: 'active' }).first();
      const usedHours = entitlement.total_days * DAILY_HOURS - (7 * DAILY_HOURS + 3);
      assert.deepEqual(
        [entitlement.used_days, Number(entitlement.used_hours)],
        [Math.floor(usedHours / DAILY_HOURS), usedHours % DAILY_HOURS]
      );
    }));

  it('si la observación dice fin de periodo vacacional no quedan días disponibles', () =>
    inRolledBackTransaction(async (trx) => {
      await importNotices(trx, [notice({ remarks: 'FIN DE PERIODO VACACIONAL', remaining_days: 0, remaining_hours: 0 })]);

      const entitlement = await trx('vacation_entitlements').where({ employee_id: CARLOS.id, status: 'active' }).first();
      assert.deepEqual([entitlement.used_days, Number(entitlement.used_hours)], [entitlement.total_days, 0]);
    }));

  it('rechaza un motivo que no existe', () =>
    inRolledBackTransaction(async (trx) => {
      await assert.rejects(importNotices(trx, [notice({ reason: 'Inventado' })]), /unknown reason: Inventado/);
    }));

  it('la carga única se niega si ya hay avisos y los carga si la tabla está vacía', () =>
    inRolledBackTransaction(async (trx) => {
      await assert.rejects(importNoticesOnce(trx, [notice()]), /ya tiene registros/);

      await trx('notices').del();
      const result = await importNoticesOnce(trx, [notice(), notice({ employee_number: '9999' })]);

      assert.deepEqual(result, { imported: 1, skipped: 1 });
    }));
});
