const config = require('./src/config');

const settings = {
  client: 'pg',
  connection: config.db,
  pool: {
    afterCreate: (connection, done) => connection.query(`SET TIME ZONE '${config.timeZone}'`, done),
  },
  migrations: {
    directory: './src/db/migrations',
  },
  seeds: {
    directory: config.env === 'test' ? './test/seeds' : './src/db/seeds',
  },
};

module.exports = {
  development: settings,
  test: settings,
  production: settings,
};
