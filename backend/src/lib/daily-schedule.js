const DAY_MS = 24 * 60 * 60 * 1000;
const MARGIN_MS = 1000;

const msSinceMidnight = (timeZone, now) => {
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const [hour, minute, second] = clock.format(now).split(':').map(Number);
  return ((hour * 60 + minute) * 60 + second) * 1000 + now.getMilliseconds();
};

const msUntilNextDay = (timeZone, now = new Date()) => DAY_MS - msSinceMidnight(timeZone, now) + MARGIN_MS;

const everyDay = (timeZone, task) => {
  const wait = () => setTimeout(async () => {
    await task();
    wait();
  }, msUntilNextDay(timeZone));
  wait();
};

module.exports = { everyDay, msUntilNextDay };
