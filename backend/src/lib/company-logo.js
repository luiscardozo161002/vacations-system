const db = require('../db');
const config = require('../config');

const logoUrl = (table = 'company', alias = 'logo') =>
  db.raw(
    `CASE WHEN ??.logo_data IS NOT NULL
       THEN ? || '/api/v1/companies/' || ??.company_id || '/logo\\?v=' || floor(extract(epoch FROM ??.updated_at))::bigint
     END AS ??`,
    [table, config.app.publicUrl, table, table, alias]
  );

module.exports = { logoUrl };
