const { resetSequence } = require('../seed-helpers');

const REASONS = [
  { reason_id: 1, description: 'Permiso Personal', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 2, description: 'Castigo', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 3, description: 'Onomástico', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 4, description: 'Comisión De Trabajo', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 5, description: 'Vacaciones', requires_approval: true, affects_vacation_balance: true },
  { reason_id: 6, description: 'Tiempo Por Tiempo', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 7, description: 'Natalicio', requires_approval: true, affects_vacation_balance: false },
  { reason_id: 8, description: 'Deceso', requires_approval: true, affects_vacation_balance: false },
];

exports.seed = async function (knex) {
  await knex('reasons').insert(REASONS);
  await resetSequence(knex, 'reasons', 'reason_id');
};
