const GRANT = { role: 'USER', permission: 'balances:update' };

const grantIds = async (knex) => {
  const role = await knex('roles').where('role_code', GRANT.role).first('role_id');
  const permission = await knex('permissions').where('permission_code', GRANT.permission).first('permission_id');
  return role && permission ? { role_id: role.role_id, permission_id: permission.permission_id } : null;
};

exports.up = async function (knex) {
  const ids = await grantIds(knex);
  if (ids) await knex('role_permissions').where(ids).del();
};

exports.down = async function (knex) {
  const ids = await grantIds(knex);
  if (ids && !(await knex('role_permissions').where(ids).first())) await knex('role_permissions').insert(ids);
};
