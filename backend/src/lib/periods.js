'use strict';

const config = require('../config');

const { dayMs } = config.time;
const { reminderDays } = config.work;

const PERIOD_START_MONTH_DAY = '01-01';
const PERIOD_END_MONTH_DAY = '12-11';

const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (date) => date.toISOString().slice(0, 10);

const addDays = (iso, days) => toIso(new Date(toDate(iso).getTime() + days * dayMs));

const periodOfYear = (startDate, year) => {
  const startYear = Number(startDate.slice(0, 4));
  if (year < startYear) return null;

  const end = `${year}-${PERIOD_END_MONTH_DAY}`;
  return {
    yearsOfService: Math.max(1, year - startYear),
    start: year === startYear ? startDate : `${year}-${PERIOD_START_MONTH_DAY}`,
    end,
    reminderFrom: addDays(end, -reminderDays),
  };
};

const currentPeriod = (startDate, today) => periodOfYear(startDate, Number(today.slice(0, 4)));

const openOrNextPeriod = (startDate, today) => {
  const current = currentPeriod(startDate, today);
  return current && today <= current.end ? current : periodOfYear(startDate, Number(today.slice(0, 4)) + 1);
};

module.exports = { PERIOD_START_MONTH_DAY, PERIOD_END_MONTH_DAY, addDays, currentPeriod, openOrNextPeriod };
