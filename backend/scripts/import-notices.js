const path = require('path');
const config = require('../src/config');
const { loadNotices } = require('../src/db/organization-data');
const { importMissingNotices } = require('../src/db/notices-data');
const { runCommand } = require('./cli');

const noticesFile = path.resolve(__dirname, '..', config.seed.noticesFile);

runCommand(async (db) => {
  const notices = loadNotices(noticesFile);

  if (notices.length === 0) throw new Error(`No hay avisos en ${noticesFile}`);

  const { imported, already, skipped } = await db.transaction((trx) => importMissingNotices(trx, notices));
  
  console.log(`Avisos en ${config.db.database}: ${imported} nuevos, ${already} que ya estaban, ${skipped} omitidos porque el trabajador no está registrado`);
});