const vacations = require('../../src/db/seeds/04_vacations');

const WINDOW_DAYS = 60;

exports.seed = async function (knex) {
  await vacations.seed(knex);
  await knex('vacation_entitlements').update({
    period_start: knex.raw('LEAST(period_start, CURRENT_DATE - ?::int)', [WINDOW_DAYS]),
    period_end: knex.raw('GREATEST(period_end, CURRENT_DATE + ?::int)', [WINDOW_DAYS]),
  });
};
