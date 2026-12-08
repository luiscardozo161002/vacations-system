const { resetSequence } = require('../seed-helpers');
const { ACCRUAL_RULES, insertCurrentPeriodEntitlements } = require('../reference-data');
const { loadEmployees } = require('../organization-data');

exports.seed = async function (knex) {
  await knex('vacation_accrual_rules').insert(ACCRUAL_RULES);
  await resetSequence(knex, 'vacation_accrual_rules', 'rule_id');

  await insertCurrentPeriodEntitlements(knex, loadEmployees());
};
