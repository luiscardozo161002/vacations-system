const KNOWN_ORDER = { Hidalgo: 1, Campeche: 2, Puebla: 3 };

exports.up = async function (knex) {
  await knex.schema.alterTable('branches', (table) => {
    table.integer('sort_order').notNullable().defaultTo(100);
  });
  for (const [branchName, sortOrder] of Object.entries(KNOWN_ORDER)) {
    await knex('branches').where('branch_name', branchName).update({ sort_order: sortOrder });
  }
};

exports.down = function (knex) {
  return knex.schema.alterTable('branches', (table) => {
    table.dropColumn('sort_order');
  });
};
