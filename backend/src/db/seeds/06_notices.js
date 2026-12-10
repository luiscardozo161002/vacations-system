const { loadNotices } = require('../organization-data');
const { importNotices } = require('../notices-data');

exports.seed = async function (knex) {
  const { imported, skipped } = await importNotices(knex, loadNotices());
  console.log(`Notices: ${imported} loaded, ${skipped} skipped because the employee is not registered`);
};
