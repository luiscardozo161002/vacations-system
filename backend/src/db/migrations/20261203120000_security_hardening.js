exports.up = async function (knex) {
  await knex.schema.createTable('rate_limits', (table) => {
    table.string('key', 200).primary();
    table.integer('hits').notNullable();
    table.timestamp('window_start', { useTz: true }).notNullable();
  });

  await knex.schema.alterTable('users', (table) => {
    table.integer('token_version').notNullable().defaultTo(0);
  });

  await knex.schema.alterTable('user_sessions', (table) => {
    table.boolean('persistent').notNullable().defaultTo(true);
  });
};

exports.down = async function (knex) {
  await knex.schema.alterTable('user_sessions', (table) => {
    table.dropColumn('persistent');
  });
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('token_version');
  });
  await knex.schema.dropTable('rate_limits');
};
