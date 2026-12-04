const TABLES = [
  'notices',
  'vacation_entitlements',
  'reasons',
  'vacation_accrual_rules',
  'rate_limits',
  'auth_audit_log',
  'password_reset_tokens',
  'user_sessions',
  'user_branches',
  'users',
  'employees',
  'departments',
  'branches',
  'shift_schedules',
  'shifts',
  'company',
];

exports.seed = async function (knex) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The seed deletes every table and cannot run in production');
  }

  await knex.raw(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
};
