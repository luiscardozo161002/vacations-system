exports.up = async function (knex) {
  await knex.schema.alterTable('notices', (table) => {
    table.boolean('include_saturday').notNullable().defaultTo(false);
    table.boolean('include_sunday').notNullable().defaultTo(false);
  });

  await knex.raw(`
    UPDATE notices n
    SET include_saturday = TRUE
    FROM employees e
    JOIN shift_schedules s ON s.shift_id = e.shift_id
    WHERE e.employee_id = n.employee_id
      AND s.day_of_week = 6
      AND s.is_working_day
      AND n.skip_saturdays = FALSE
  `);

  await knex.schema.alterTable('notices', (table) => {
    table.dropColumn('skip_saturdays');
  });
};

exports.down = async function (knex) {
  await knex.schema.alterTable('notices', (table) => {
    table.boolean('skip_saturdays').notNullable().defaultTo(false);
  });
  await knex('notices').where('include_saturday', false).update({ skip_saturdays: true });
  await knex.schema.alterTable('notices', (table) => {
    table.dropColumn('include_saturday');
    table.dropColumn('include_sunday');
  });
};
