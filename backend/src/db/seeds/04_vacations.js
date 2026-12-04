const { resetSequence } = require('../seed-helpers');
const { ACCRUAL_RULES, INSERT_CURRENT_PERIOD_ENTITLEMENTS } = require('../reference-data');

exports.seed = async function (knex) {
  await knex('vacation_accrual_rules').insert(ACCRUAL_RULES);
  await resetSequence(knex, 'vacation_accrual_rules', 'rule_id');

  await knex.raw(INSERT_CURRENT_PERIOD_ENTITLEMENTS);
};
