const fs = require('fs');
const path = require('path');

const JO_LOGO = path.join(__dirname, '../../assets/jo_oficial.png');

exports.up = async function (knex) {
  await knex.schema.alterTable('company', (table) => {
    table.binary('logo_data');
    table.string('logo_type', 20);
  });
  await knex('company').where('folio', 'JOR').update({ logo_data: fs.readFileSync(JO_LOGO), logo_type: 'image/png' });
  await knex.schema.alterTable('company', (table) => {
    table.dropColumn('logo');
  });
};

exports.down = async function (knex) {
  await knex.schema.alterTable('company', (table) => {
    table.string('logo', 255);
  });
  await knex.schema.alterTable('company', (table) => {
    table.dropColumn('logo_data');
    table.dropColumn('logo_type');
  });
};