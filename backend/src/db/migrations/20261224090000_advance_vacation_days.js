const PERMISSION = { permission_code: 'balances:advance', description: 'Adelantar los días del siguiente periodo' };
const GRANTED_TO = ['SUPERUSER', 'USER'];

exports.up = async function (knex) {
  await knex.schema.alterTable('vacation_entitlements', (table) => {
    table.integer('advanced_days').notNullable().defaultTo(0);
  });

  await knex('permissions').insert(PERMISSION).onConflict('permission_code').ignore();
  const { permission_id } = await knex('permissions').where('permission_code', PERMISSION.permission_code).first('permission_id');
  const roles = await knex('roles').whereIn('role_code', GRANTED_TO).select('role_id');
  await knex('role_permissions')
    .insert(roles.map(({ role_id }) => ({ role_id, permission_id })))
    .onConflict(['role_id', 'permission_id'])
    .ignore();
};

exports.down = async function (knex) {
  const permission = await knex('permissions').where('permission_code', PERMISSION.permission_code).first('permission_id');
  if (permission) {
    await knex('role_permissions').where('permission_id', permission.permission_id).del();
    await knex('permissions').where('permission_id', permission.permission_id).del();
  }

  await knex.schema.alterTable('vacation_entitlements', (table) => {
    table.dropColumn('advanced_days');
  });
};
