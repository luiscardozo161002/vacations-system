const config = require('../config');
const { splitHours } = require('../lib/balance');

const BATCH_SIZE = 500;
const { defaultDailyHours } = config.work;

const LINK_VACATION_NOTICES = `
  UPDATE notices n
  SET entitlement_id = ve.entitlement_id
  FROM vacation_entitlements ve
  WHERE ve.employee_id = n.employee_id
    AND ve.status = 'active'
    AND n.status = 'approved'
    AND n.reason_id IN (SELECT reason_id FROM reasons WHERE affects_vacation_balance)
    AND n.absence_start_date BETWEEN ve.period_start AND ve.period_end
`;

const ADD_USED_TIME = (marks) => `
  UPDATE vacation_entitlements ve
  SET used_days = ve.used_days + taken.days, used_hours = ve.used_hours + taken.hours
  FROM (
    SELECT entitlement_id, SUM(days_taken) AS days, SUM(hours_taken) AS hours
    FROM notices
    WHERE entitlement_id IS NOT NULL AND notice_id IN (${marks})
    GROUP BY entitlement_id
  ) taken
  WHERE taken.entitlement_id = ve.entitlement_id
`;

const SUM_USED_TIME = `
  UPDATE vacation_entitlements ve
  SET used_days = taken.days, used_hours = taken.hours
  FROM (
    SELECT entitlement_id, SUM(days_taken) AS days, SUM(hours_taken) AS hours
    FROM notices
    WHERE entitlement_id IS NOT NULL
    GROUP BY entitlement_id
  ) taken
  WHERE taken.entitlement_id = ve.entitlement_id
`;

const idsBy = async (knex, table, key, id) => new Map((await knex(table).select(key, id)).map((row) => [String(row[key]), row[id]]));

const findManagers = async (knex) => {
  const rows = await knex('employees as e')
    .join('departments as d', 'd.department_id', 'e.department_id')
    .join('user_branches as ub', 'ub.branch_id', 'd.branch_id')
    .join('users as u', 'u.user_id', 'ub.user_id')
    .join('roles as r', 'r.role_id', 'u.role_id')
    .where('u.status', 'active')
    .whereNot('r.role_code', config.roles.global)
    .whereRaw("'approve' = ANY(u.review_actions)")
    .orderBy('u.user_id')
    .select('e.employee_id', 'u.user_id');

  const managers = new Map();
  rows.forEach(({ employee_id: employeeId, user_id: userId }) => managers.has(employeeId) || managers.set(employeeId, userId));
  return managers;
};

const toNotice = (notice, employeeId, reasonId, managerId) => ({
  employee_id: employeeId,
  reason_id: reasonId,
  kind: 'notice',
  status: notice.approved ? 'approved' : 'cancelled',
  absence_start_date: notice.start_date,
  absence_end_date: notice.end_date,
  days_taken: notice.days,
  hours_taken: notice.hours,
  remarks: notice.remarks,
  request_date: notice.notice_date,
  approved_at: notice.approved ? notice.notice_date : null,
  created_by: managerId ?? null,
  approved_by: notice.approved ? (managerId ?? null) : null,
});

const byNoticeDate = (a, b) => a.notice_date.localeCompare(b.notice_date) || a.start_date.localeCompare(b.start_date);

const lastRemainingNote = (notices, employeeNumber, entitlement) =>
  notices
    .filter(
      (notice) =>
        notice.employee_number === employeeNumber &&
        notice.approved &&
        notice.remaining_days !== undefined &&
        notice.start_date >= entitlement.period_start &&
        notice.start_date <= entitlement.period_end
    )
    .sort(byNoticeDate)
    .at(-1);

const applyRemainingFromNotes = async (knex, notices) => {
  const entitlements = await knex('vacation_entitlements as ve')
    .join('employees as e', 'e.employee_id', 've.employee_id')
    .where('ve.status', 'active')
    .select('ve.entitlement_id', 've.total_days', 'e.employee_number', knex.raw('ve.period_start::text AS period_start'), knex.raw('ve.period_end::text AS period_end'));

  for (const entitlement of entitlements) {
    const note = lastRemainingNote(notices, String(entitlement.employee_number), entitlement);
    if (!note) continue;

    const left = note.remaining_days * defaultDailyHours + note.remaining_hours;
    const used = splitHours(Math.max(0, entitlement.total_days * defaultDailyHours - left), defaultDailyHours);
    await knex('vacation_entitlements')
      .where('entitlement_id', entitlement.entitlement_id)
      .update({ used_days: used.days, used_hours: used.hours });
  }
};

const buildRows = async (knex, notices) => {
  const employees = await idsBy(knex, 'employees', 'employee_number', 'employee_id');
  const reasons = await idsBy(knex, 'reasons', 'description', 'reason_id');
  const managers = await findManagers(knex);
  const registered = notices.filter((notice) => employees.has(notice.employee_number));

  const rows = registered.map((notice) => {
    if (!reasons.has(notice.reason)) throw new Error(`Notice for employee ${notice.employee_number} has an unknown reason: ${notice.reason}`);
    const employeeId = employees.get(notice.employee_number);
    return toNotice(notice, employeeId, reasons.get(notice.reason), managers.get(employeeId));
  });

  return { registered, rows };
};

const importNotices = async (knex, notices) => {
  const { registered, rows } = await buildRows(knex, notices);

  await knex.batchInsert('notices', rows, BATCH_SIZE);
  await knex.raw(LINK_VACATION_NOTICES);
  await knex.raw(SUM_USED_TIME);
  await applyRemainingFromNotes(knex, registered);

  return { imported: rows.length, skipped: notices.length - rows.length };
};
const noticeKey = (employeeNumber, reason, noticeDate, startDate, endDate) =>
  [employeeNumber, reason, noticeDate, startDate, endDate].join('|');

const countLoaded = async (knex) => {
  const rows = await knex('notices as n')
    .join('employees as e', 'e.employee_id', 'n.employee_id')
    .join('reasons as r', 'r.reason_id', 'n.reason_id')
    .where('n.kind', 'notice')
    .select(
      'e.employee_number',
      'r.description',
      knex.raw('n.request_date::date::text AS notice_date'),
      knex.raw('n.absence_start_date::text AS start_date'),
      knex.raw('n.absence_end_date::text AS end_date')
    );

  const counts = new Map();
  rows.forEach((row) => {
    const key = noticeKey(String(row.employee_number), row.description, row.notice_date, row.start_date, row.end_date);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return counts;
};

const importMissingNotices = async (knex, notices) => {
  const loaded = await countLoaded(knex);
  const missing = notices.filter((notice) => {
    const key = noticeKey(notice.employee_number, notice.reason, notice.notice_date, notice.start_date, notice.end_date);
    const left = loaded.get(key) ?? 0;
    if (left > 0) loaded.set(key, left - 1);
    return left === 0;
  });
  const { registered, rows } = await buildRows(knex, missing);
  const result = { imported: rows.length, skipped: missing.length - rows.length, already: notices.length - missing.length };
  if (rows.length === 0) return result;

  const ids = (await knex.batchInsert('notices', rows, BATCH_SIZE).returning('notice_id')).map((row) => row.notice_id ?? row);
  const marks = ids.map(() => '?').join(', ');
  await knex.raw(`${LINK_VACATION_NOTICES} AND n.notice_id IN (${marks})`, ids);
  await knex.raw(ADD_USED_TIME(marks), ids);
  await applyRemainingFromNotes(knex, registered);

  return result;
};

module.exports = { importNotices, importMissingNotices };