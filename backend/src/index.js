const createServer = require('./server');
const config = require('./config');
const rollover = require('./plugins/vacation-entitlements/rollover');
const birthdays = require('./plugins/employees/birthdays');
const RateLimiter = require('./lib/rate-limiter');
const { everyDay } = require('./lib/daily-schedule');

const DAY_SECONDS = 24 * 60 * 60;

class Application {
  async start() {
    const server = await createServer();
    await server.start();
    console.log(`Server listening on ${server.info.uri}`);

    if (config.env === 'production' && config.proxy.trusted.length === 0) {
      console.warn('TRUSTED_PROXIES is empty: every request will look like it comes from the proxy address');
    }

    if (config.env !== 'test') this.scheduleRollover();
  }

  scheduleRollover() {
    this.runRollover();
    everyDay(config.timeZone, () => this.runRollover());
  }

  async runRollover() {
    try {
      await RateLimiter.purge(DAY_SECONDS);
      const { date, created, expired, cancelled_requests, reminders, skipped } = await rollover.run();
      console.log(
        `Periods ${date}: ${created} opened, ${expired} expired, ${cancelled_requests} requests cancelled, ${reminders} reminders, ${skipped.length} skipped`
      );
      console.log(`Birthdays ${date}: ${await birthdays.run(date)} greeted`);
    } catch (err) {
      console.error('Could not generate the periods', err);
    }
  }
}

process.on('unhandledRejection', (err) => {
  console.error(err);
  process.exit(1);
});

new Application().start();
