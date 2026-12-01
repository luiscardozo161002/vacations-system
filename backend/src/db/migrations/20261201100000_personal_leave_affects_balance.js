exports.up = (knex) => knex('reasons').where('description', 'Permiso Personal').update({ affects_vacation_balance: true });

exports.down = (knex) => knex('reasons').where('description', 'Permiso Personal').update({ affects_vacation_balance: false });
