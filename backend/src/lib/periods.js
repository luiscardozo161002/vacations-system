'use strict';

const config = require('../config');

const { dayMs } = config.time;
const { reminderDays } = config.work;

const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (date) => date.toISOString().slice(0, 10);

const addDays = (iso, days) => toIso(new Date(toDate(iso).getTime() + days * dayMs));

const addYears = (iso, years) => {
  const [year, month, day] = iso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year + years, month, 0)).getUTCDate();
  return toIso(new Date(Date.UTC(year + years, month - 1, Math.min(day, lastDay))));
};

const completedYears = (startDate, today) => {
  const years = Number(today.slice(0, 4)) - Number(startDate.slice(0, 4));
  return addYears(startDate, years) > today ? years - 1 : years;
};

const anniversaryPeriod = (startDate, years) => {
  const end = addDays(addYears(startDate, years + 1), -1);
  return { yearsOfService: years, start: addYears(startDate, years), end, reminderFrom: addDays(end, -reminderDays) };
};

const currentPeriod = (startDate, today) => {
  const years = completedYears(startDate, today);
  return years >= 1 ? anniversaryPeriod(startDate, years) : null;
};

const openOrNextPeriod = (startDate, today) => currentPeriod(startDate, today) ?? anniversaryPeriod(startDate, 1);

module.exports = { addDays, anniversaryPeriod, currentPeriod, openOrNextPeriod };
