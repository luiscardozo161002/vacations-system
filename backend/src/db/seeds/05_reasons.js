const { resetSequence } = require('../seed-helpers');
const { REASONS } = require('../reference-data');

exports.seed = async function (knex) {
  await knex('reasons').insert(REASONS);
  await resetSequence(knex, 'reasons', 'reason_id');
};
