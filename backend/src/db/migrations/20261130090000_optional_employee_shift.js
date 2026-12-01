exports.up = function (knex) {
  return knex.raw('ALTER TABLE employees ALTER COLUMN shift_id DROP NOT NULL');
};

exports.down = function (knex) {
  return knex.raw('ALTER TABLE employees ALTER COLUMN shift_id SET NOT NULL');
};
