const password = require('../../lib/password');
const config = require('../../config');
const { resetSequence } = require('../seed-helpers');

const SCOPED_USER_BRANCH_CODES = ['JOR_CAMP', 'JOR_HGO'];

const missingVariables = ({ password: secret, superuser, user }) =>
  Object.entries({
    SEED_PASSWORD: secret,
    SEED_SUPERUSER_USERNAME: superuser.username,
    SEED_SUPERUSER_EMAIL: superuser.email,
    SEED_USER_USERNAME: user.username,
    SEED_USER_EMAIL: user.email,
  })
    .filter(([, value]) => !value)
    .map(([name]) => name);

exports.seed = async function (knex) {
  const missing = missingVariables(config.seed);
  if (missing.length > 0) throw new Error(`These variables are required to create the demo accounts: ${missing.join(', ')}`);

  const { superuser, user } = config.seed;
  const passwordHash = await password.hash(config.seed.password);
  const roles = await knex('roles').select('role_id', 'role_code');
  const roleIds = Object.fromEntries(roles.map((role) => [role.role_code, role.role_id]));

  await knex('users').insert([
    { user_id: 1, employee_id: null, role_id: roleIds[config.roles.global], ...superuser, password_hash: passwordHash, status: 'active' },
    { user_id: 2, employee_id: null, role_id: roleIds[config.roles.scoped], ...user, password_hash: passwordHash, status: 'active' },
  ]);
  await resetSequence(knex, 'users', 'user_id');

  const branchIds = await knex('branches').whereIn('code', SCOPED_USER_BRANCH_CODES).pluck('branch_id');
  await knex('user_branches').insert(branchIds.map((branch_id) => ({ user_id: 2, branch_id })));
};
