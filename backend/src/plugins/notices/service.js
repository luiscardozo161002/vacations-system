const CrudService = require('../../lib/crud/crud-service');
const repository = require('./repository');
const balance = require('./balance');
const notifier = require('./notifications');
const noticePdf = require('./pdf');
const db = require('../../db');
const { AppError } = require('../../lib/app-error');
const { EDITABLE_FIELDS, WRITABLE_FIELDS } = require('./fields');
const DataScope = require('../../lib/data-scope');
const employeeDetails = require('../../lib/employee-details');
const { balanceColumns, toTotalHours, splitHours } = require('../../lib/balance');
const entitlements = require('../vacation-entitlements/service');

const csv = require('../../lib/csv');
const { toMexicanDate } = require('../../lib/mexican-date');

const EXPORT_HEADERS = [
  'NÚMERO DE TRABAJADOR',
  'NOMBRE COMPLETO',
  'NÚMERO DE AVISO DE AUSENCIA',
  'MOTIVO',
  'FECHA INICIO DE AUSENCIA',
  'FECHA FIN DE AUSENCIA',
  'HORA INICIO DE AUSENCIA',
  'HORA FIN DE AUSENCIA',
  'DÍAS OTORGADOS',
  'DÍAS USADOS',
  'DÍAS DISPONIBLES',
  'HORAS USADAS',
  'HORAS DISPONIBLES',
  'OBSERVACIONES',
];

const REVIEW_PERMISSION = 'approvals:review';
const REGISTER_PERMISSION = 'notices:create';

const BALANCE_FIELDS = [
  'employee_id',
  'reason_id',
  'absence_start_date',
  'absence_end_date',
  'absence_start_time',
  'absence_end_time',
  'include_saturday',
  'include_sunday',
];

const ACTIONS = {
  approve: { verb: 'aprobar', from: ['pending'], to: 'approved' },
  reject: { verb: 'rechazar', from: ['pending'], to: 'rejected' },
  cancel: { verb: 'cancelar', from: ['pending', 'approved'], to: 'cancelled', onlyBeforeStart: ['approved'] },
};

const ruleFor = (action, scope) => (scope.isGlobal ? { ...ACTIONS[action], onlyBeforeStart: [] } : ACTIONS[action]);

const OWNER_CANCEL = { verb: 'cancelar', from: ['pending'], to: 'cancelled' };

const STATUS_LABELS = {
  pending: 'pendiente',
  approved: 'aprobado',
  rejected: 'rechazado',
  cancelled: 'cancelado',
};

const takenFrom = (evaluation) => ({
  days_taken: evaluation.breakdown.days,
  hours_taken: evaluation.breakdown.hours,
});

class NoticeService extends CrudService {
  constructor({ balance, notifier, noticePdf, entitlements, ...crud }) {
    super(crud);
    this.balance = balance;
    this.notifier = notifier;
    this.noticePdf = noticePdf;
    this.entitlements = entitlements;
  }

  async ensureEmployeeAllowed(scope, employeeId) {
    if (!(await scope.allowsEmployee(employeeId))) {
      throw new AppError('INVALID_EMPLOYEE', 'El empleado no existe');
    }
  }

  ensureEmployeeInScope(credentials, employeeId) {
    return this.ensureEmployeeAllowed(DataScope.from(credentials), employeeId);
  }

  async describeAll(notices) {
    const employees = await employeeDetails.find(notices.map((notice) => notice.employee_id));
    const reasonIds = [...new Set(notices.map((notice) => notice.reason_id))];
    const reasons = new Map(
      (await db('reasons').whereIn('reason_id', reasonIds).select('reason_id', 'description')).map((reason) => [
        reason.reason_id,
        reason.description,
      ])
    );

    return notices.map((notice) => {
      const employee = employees.get(notice.employee_id);
      return {
        ...notice,
        employee_name: employee?.employee_name ?? null,
        employee_number: employee?.employee_number ?? null,
        department_name: employee?.department_name ?? null,
        reason_description: reasons.get(notice.reason_id) ?? null,
      };
    });
  }

  async describe(notice) {
    return (await this.describeAll([notice]))[0];
  }

  async list(filters, scope) {
    const page = await super.list(filters, scope);
    return { ...page, data: await this.describeAll(page.data) };
  }

  async findRunningBalances(notices, details) {
    const entitlementIds = [...new Set(notices.filter((notice) => notice.status === 'approved' && notice.entitlement_id).map((notice) => notice.entitlement_id))];
    const [entitlementRows, linked] = await Promise.all([
      db('vacation_entitlements').whereIn('entitlement_id', entitlementIds).select('entitlement_id', 'employee_id', 'total_days', 'used_days', 'used_hours'),
      db('notices')
        .whereIn('entitlement_id', entitlementIds)
        .where('status', 'approved')
        .orderBy([{ column: 'absence_start_date' }, { column: 'notice_id' }])
        .select('notice_id', 'entitlement_id', 'days_taken', 'hours_taken'),
    ]);

    const balances = new Map();
    for (const entitlement of entitlementRows) {
      const { daily_hours: dailyHours } = details.get(entitlement.employee_id);
      let used = toTotalHours(entitlement.used_days, entitlement.used_hours, dailyHours);
      for (const notice of linked.filter((row) => row.entitlement_id === entitlement.entitlement_id).reverse()) {
        const { days, hours } = splitHours(Math.max(0, used), dailyHours);
        balances.set(notice.notice_id, { ...entitlement, used_days: days, used_hours: hours });
        used -= toTotalHours(notice.days_taken, notice.hours_taken, dailyHours);
      }
    }
    return balances;
  }

  async exportCsv(filters, scope) {
    const notices = await this.describeAll(await this.repository.exportRows(filters, scope));
    const details = await employeeDetails.find(notices.map((notice) => notice.employee_id));
    const balances = await this.findRunningBalances(notices, details);

    return csv.write([
      EXPORT_HEADERS,
      ...notices.map((notice) => [
        notice.employee_number,
        notice.employee_name,
        notice.notice_id,
        notice.reason_description,
        toMexicanDate(notice.absence_start_date),
        toMexicanDate(notice.absence_end_date),
        notice.absence_start_time?.slice(0, 5) ?? '',
        notice.absence_end_time?.slice(0, 5) ?? '',
        ...balanceColumns(balances.get(notice.notice_id), details.get(notice.employee_id).daily_hours),
        notice.remarks ?? '',
      ]),
    ]);
  }
  findInScope(id, scope) {
    return super.findById(id, scope);
  }

  async findById(id, scope) {
    return this.describe(await this.findInScope(id, scope));
  }

  async evaluateWithoutNotice(data, noticeId) {
    const trx = await db.transaction();
    try {
      const own = noticeId && (await trx('notices').where({ notice_id: noticeId, employee_id: data.employee_id, status: 'approved' }).first());
      if (own) await this.balance.refund(trx, own);
      return await this.balance.evaluate(trx, data);
    } finally {
      await trx.rollback();
    }
  }

  async preview({ ignore_notice_id: ignoreNoticeId, ...data }, credentials) {
    await this.ensureEmployeeInScope(credentials, data.employee_id);
    const evaluation = await this.evaluateWithoutNotice(data, ignoreNoticeId);
    const error = evaluation.error ?? (await this.balance.overlapProblem(db, data, ignoreNoticeId));
    return { ...this.balance.toResponse({ ...evaluation, error }), ...(await this.balance.shiftInfo(db, data, ignoreNoticeId)) };
  }

  async create(data, credentials) {
    await this.ensureEmployeeInScope(credentials, data.employee_id);
    const registersNotice = credentials.scope.includes(REGISTER_PERMISSION);

    const notice = await db.transaction(async (trx) => {
      const evaluation = await this.balance.evaluate(trx, data, { lock: registersNotice });
      this.balance.assertValid(evaluation);
      this.balance.assertValid({ error: await this.balance.overlapProblem(trx, data) });
      await this.balance.assertHoursFree(trx, data);

      const record = { ...this.pick(data, WRITABLE_FIELDS), ...takenFrom(evaluation), created_by: credentials.user_id };

      if (!registersNotice) {
        return this.repository.create({ ...record, kind: 'request', status: 'pending' }, trx);
      }

      return this.repository.create(
        {
          ...record,
          kind: 'notice',
          status: 'approved',
          approved_by: credentials.user_id,
          approved_at: trx.fn.now(),
          entitlement_id: await this.balance.discount(trx, evaluation),
        },
        trx
      );
    });
    const described = await this.describe(notice);
    if (described.kind === 'notice') await this.notifier.notifyEmployee(described, credentials.user_id);
    else await this.notifier.notifyReviewers(described);
    return described;
  }

  async update(id, data, scope) {
    const current = await this.findInScope(id, scope);
    const changes = this.pick(data, WRITABLE_FIELDS);
    if (changes.employee_id !== undefined) await this.ensureEmployeeAllowed(scope, changes.employee_id);

    if (!BALANCE_FIELDS.some((field) => changes[field] !== undefined)) {
      return this.describe(await this.repository.update(id, changes, scope));
    }

    if (current.status === 'approved') return this.reschedule(current, changes);

    if (current.status !== 'pending') {
      throw new AppError('NOTICE_LOCKED', 'Solo se pueden cambiar trabajador, fechas y motivo de un aviso pendiente o aprobado');
    }

    const evaluation = await this.balance.evaluate(db, { ...current, ...changes });
    this.balance.assertValid(evaluation);
    this.balance.assertValid({ error: await this.balance.overlapProblem(db, { ...current, ...changes }, id) });
    await this.balance.assertHoursFree(db, { ...current, ...changes }, id);
    return this.describe(await this.repository.update(id, { ...changes, ...takenFrom(evaluation) }, scope));
  }

  async reschedule(current, changes) {
    const next = { ...current, ...changes };

    const notice = await db.transaction(async (trx) => {
      await this.balance.refund(trx, current);
      const evaluation = await this.balance.evaluate(trx, next, { lock: true });
      this.balance.assertValid(evaluation);
      this.balance.assertValid({ error: await this.balance.overlapProblem(trx, next, current.notice_id) });
      await this.balance.assertHoursFree(trx, next, current.notice_id);

      return this.repository.patchById(
        current.notice_id,
        { ...changes, ...takenFrom(evaluation), entitlement_id: await this.balance.discount(trx, evaluation) },
        trx
      );
    });
    return this.describe(notice);
  }

  rejectionMessage(rule, notice) {
    if (rule.onlyBeforeStart?.includes(notice.status)) {
      return `No se puede ${rule.verb}: la ausencia ya empezó`;
    }
    return `No se puede ${rule.verb} un aviso ${STATUS_LABELS[notice.status]}`;
  }

  async applyBalance(trx, notice) {
    if (notice.status === 'cancelled') {
      await this.balance.refund(trx, notice);
      return notice;
    }

    if (notice.status !== 'approved') return notice;

    const evaluation = await this.balance.evaluate(trx, notice, { lock: true });
    this.balance.assertValid(evaluation);
    return this.repository.patchById(
      notice.notice_id,
      { ...takenFrom(evaluation), entitlement_id: await this.balance.discount(trx, evaluation) },
      trx
    );
  }

  async resolve(id, action, credentials) {
    const scope = DataScope.from(credentials);
    await this.findInScope(id, scope);
    const isReviewer = credentials.scope.includes(REVIEW_PERMISSION);

    if (isReviewer) {
      const allowed = await this.repository.findReviewActions(credentials.user_id);
      if (!allowed.includes(action)) {
        throw new AppError('REVIEW_ACTION_FORBIDDEN', `No tienes permitido ${ACTIONS[action].verb} avisos`);
      }
    }

    const rule = isReviewer ? ruleFor(action, scope) : OWNER_CANCEL;
    const patch = action === 'approve' ? { approved_by: credentials.user_id, approved_at: db.fn.now() } : {};

    const notice = await db.transaction(async (trx) => {
      const updated = await this.repository.transition(id, rule, patch, trx);
      if (!updated) {
        throw new AppError('INVALID_TRANSITION', this.rejectionMessage(rule, await this.repository.findById(id, scope)));
      }
      return this.applyBalance(trx, updated);
    });
    const described = await this.describe(notice);
    await this.notifier.notifyEmployee(described, credentials.user_id);
    return described;
  }

  findCompany(employeeId) {
    return db('employees as e')
      .join('departments as d', 'd.department_id', 'e.department_id')
      .join('branches as b', 'b.branch_id', 'd.branch_id')
      .join('company as c', 'c.company_id', 'b.company_id')
      .where('e.employee_id', employeeId)
      .first('c.company_name', 'c.rfc', 'c.logo_data', 'c.phone_number', db.raw('COALESCE(b.location, c.location) AS location'));
  }

  async pdf(id, scope) {
    const notice = await this.findById(id, scope);
    if (notice.status !== 'approved') {
      throw new AppError('NOTICE_NOT_APPROVED', 'Solo se puede descargar el PDF de un aviso aprobado');
    }

    const [company, balances] = await Promise.all([
      this.findCompany(notice.employee_id),
      this.entitlements.list(
        { employee_id: notice.employee_id, status: 'active', sort: '-period_start', page: 1, pageSize: 1 },
        scope
      ),
    ]);
    return this.noticePdf.render({ notice, company, balance: balances.data[0] ?? null });
  }
}

module.exports = new NoticeService({
  repository,
  balance,
  notifier,
  noticePdf,
  entitlements,
  editableFields: EDITABLE_FIELDS,
  notFound: { code: 'NOTICE_NOT_FOUND', message: 'El aviso no existe' },
});
