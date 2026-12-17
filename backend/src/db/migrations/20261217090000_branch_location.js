const LOCATIONS = {
  JOR_HGO: 'AV. Tulancingo 103 edif. B int 3 Col San Miguel Vindhó.\nTula de Allende, Hidalgo. Código Postal: 42842',
  JOR_CAMP: 'PUERTO DE SEYBAPLAYA, CAMPECHE',
};

exports.up = async function (knex) {
  await knex.schema.alterTable('branches', (table) => {
    table.text('location');
  });
  for (const [code, location] of Object.entries(LOCATIONS)) {
    await knex('branches').where({ code }).update({ location });
  }
};

exports.down = function (knex) {
  return knex.schema.alterTable('branches', (table) => {
    table.dropColumn('location');
  });
};
