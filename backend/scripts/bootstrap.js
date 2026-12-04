const path = require('path');
const config = require('../src/config');
const { loadBaseData } = require('../src/db/bootstrap');
const { runCommand } = require('./cli');

const employeesFile = path.resolve(__dirname, '..', config.seed.employeesFile);

runCommand(async (db) => {
  const inserted = await db.transaction((trx) => loadBaseData(trx, { employeesFile }));
  console.log(`Datos base cargados en ${config.db.database}:`);
  Object.entries(inserted).forEach(([table, count]) => console.log(`  ${table}: ${count} nuevos`));
});
