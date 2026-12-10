const path = require('path');
const config = require('../src/config');
const { loadNotices } = require('../src/db/organization-data');
const { importNoticesOnce } = require('../src/db/notices-data');
const { runCommand } = require('./cli');

const noticesFile = path.resolve(__dirname, '..', config.seed.noticesFile);

runCommand(async (db) => {
  const notices = loadNotices(noticesFile);
  if (notices.length === 0) throw new Error(`No hay avisos en ${noticesFile}`);

  const { imported, skipped } = await db.transaction((trx) => importNoticesOnce(trx, notices));
  console.log(`Avisos cargados en ${config.db.database}: ${imported} nuevos, ${skipped} omitidos porque el trabajador no está registrado`);
});