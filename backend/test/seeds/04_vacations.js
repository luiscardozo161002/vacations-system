const vacations = require('../../src/db/seeds/04_vacations');

const MIN_OPEN_DAYS = 60;

exports.seed = async function (knex) {
  await vacations.seed(knex);
  await knex('vacation_entitlements').update({
    period_end: knex.raw('GREATEST(period_end, CURRENT_DATE + ?::int)', [MIN_OPEN_DAYS]),
  });
};
