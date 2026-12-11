'use strict';

const config = require('../config');

const EPSILON = config.balance.epsilon;

const round2 = (value) => Math.round(value * 100) / 100;

const toTotalHours = (days, hours, dailyHours) => days * dailyHours + Number(hours);

const splitHours = (totalHours, dailyHours) => {
  const days = Math.floor((totalHours + EPSILON) / dailyHours);
  return { days, hours: round2(Math.max(0, totalHours - days * dailyHours)) };
};

const describe = ({ days, hours }) => {
  const parts = [`${days} ${days === 1 ? 'día' : 'días'}`];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hora' : 'horas'}`);
  return parts.join(' y ');
};

const EMPTY_BALANCE = ['', '', '', '', ''];

const balanceColumns = (entitlement, dailyHours) => {
  if (!entitlement) return EMPTY_BALANCE;
  const { total_days: total, used_days: usedDays, used_hours: usedHours } = entitlement;
  const available = splitHours(Math.max(0, total * dailyHours - toTotalHours(usedDays, usedHours, dailyHours)), dailyHours);
  return [total, usedDays, available.days, Number(usedHours), available.hours];
};

module.exports = { EPSILON, toTotalHours, splitHours, describe, balanceColumns };
