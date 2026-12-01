const password = require('../../lib/password');
const { resetSequence } = require('../seed-helpers');

const DEV_PASSWORD = 'Vacaciones2026!';
const CAMPECHE = 1;
const HIDALGO = 3;

exports.seed = async function (knex) {
  const passwordHash = await password.hash(DEV_PASSWORD);
  const roles = await knex('roles').select('role_id', 'role_code');
  const roleIds = Object.fromEntries(roles.map((role) => [role.role_code, role.role_id]));

  await knex('users').insert([
    { user_id: 1, employee_id: null, role_id: roleIds.SUPERUSER, username: 'sysadmin', email: 'sysadmin@grupo-jo.com', password_hash: passwordHash, status: 'active' },
    { user_id: 2, employee_id: null, role_id: roleIds.USER, username: 'r.jimenez', email: 'r.jimenez@jo.com.mx', password_hash: passwordHash, status: 'active' },
  ]);
  await resetSequence(knex, 'users', 'user_id');

  await knex('user_branches').insert([
    { user_id: 2, branch_id: CAMPECHE },
    { user_id: 2, branch_id: HIDALGO },
  ]);
};
