'use strict';

const config = require('../config');

const { dayMs } = config.time;
const { defaultDailyHours, defaultCheckInHour, defaultWorkingWeekdays } = config.work;

const toHours = (time) => {
  const [hours, minutes = 0] = time.split(':').map(Number);
  return hours + minutes / 60;
};

const round2 = (value) => Math.round(value * 100) / 100;

const datesBetween = (startDate, endDate) => {
  const dates = [];
  const end = Date.parse(`${endDate}T00:00:00Z`);
  for (let time = Date.parse(`${startDate}T00:00:00Z`); time <= end; time += dayMs) {
    dates.push(new Date(time));
  }
  return dates;
};

const isoWeekday = (date) => date.getUTCDay() || 7;

const SATURDAY = 6;
const SUNDAY = 7;

const isWorking = (day) => Boolean(day?.is_working_day && day.check_in_time && day.check_out_time);

const firstWorkingDay = (schedule) =>
  [...schedule].sort((a, b) => a.day_of_week - b.day_of_week).find(isWorking);

const weekendDay = (schedule, weekday, enabled) => {
  if (!enabled) return { day_of_week: weekday, is_working_day: false };
  const own = schedule.find((entry) => entry.day_of_week === weekday);
  return isWorking(own) ? own : { ...firstWorkingDay(schedule), day_of_week: weekday };
};

const withWeekend = (schedule, { include_saturday: includeSaturday, include_sunday: includeSunday }) => [
  ...schedule.filter((entry) => entry.day_of_week < SATURDAY),
  weekendDay(schedule, SATURDAY, includeSaturday),
  weekendDay(schedule, SUNDAY, includeSunday),
];

const workingBlock = (schedule, date) => {
  const day = schedule.find((entry) => entry.day_of_week === isoWeekday(date));
  if (!isWorking(day)) return null;
  return { start: toHours(day.check_in_time), end: toHours(day.check_out_time) };
};

const toIsoDate = (date) => date.toISOString().slice(0, 10);

const workingDates = ({ schedule, startDate, endDate, holidays = [] }) => {
  const holidaySet = new Set(holidays);
  return datesBetween(startDate, endDate)
    .filter((date) => workingBlock(schedule, date) && !holidaySet.has(toIsoDate(date)))
    .map(toIsoDate);
};

const clock = (time) => time.slice(0, 5);

const workHoursOn = ({ schedule, date, holidays = [] }) => {
  const day = schedule.find((entry) => entry.day_of_week === isoWeekday(new Date(`${date}T00:00:00Z`)));
  if (!isWorking(day) || holidays.includes(date)) return null;
  return { start: clock(day.check_in_time), end: clock(day.check_out_time) };
};

const workingWeekdays = (schedule) =>
  schedule
    .filter(isWorking)
    .map((day) => day.day_of_week)
    .sort((a, b) => a - b);

const shiftDailyHours = (schedule) => {
  const first = firstWorkingDay(schedule);
  if (!first) return defaultDailyHours;
  return toHours(first.check_out_time) - toHours(first.check_in_time);
};

const DEFAULT_CHECK_IN_HOUR = defaultCheckInHour;
const DEFAULT_WORKING_WEEKDAYS = defaultWorkingWeekdays;
const WEEKDAYS = 7;

const toClock = (hours) =>
  `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.round((hours % 1) * 60)).padStart(2, '0')}`;

const DEFAULT_SCHEDULE = Array.from({ length: WEEKDAYS }, (_, index) => {
  const working = index < DEFAULT_WORKING_WEEKDAYS;
  return {
    day_of_week: index + 1,
    is_working_day: working,
    check_in_time: working ? toClock(DEFAULT_CHECK_IN_HOUR) : null,
    check_out_time: working ? toClock(DEFAULT_CHECK_IN_HOUR + defaultDailyHours) : null,
  };
});

const computeRequestBreakdown = ({
  schedule,
  startDate,
  endDate,
  startTime = null,
  endTime = null,
  holidays = [],
}) => {
  const dates = datesBetween(startDate, endDate);
  const startHour = startTime ? toHours(startTime) : null;
  const endHour = endTime ? toHours(endTime) : null;
  const dailyHours = shiftDailyHours(schedule);

  let fullDays = 0;
  let partialHours = 0;
  let restDays = 0;
  let holidayDays = 0;
  const holidaySet = new Set(holidays);

  dates.forEach((date, index) => {
    const block = workingBlock(schedule, date);
    if (!block) {
      restDays += 1;
      return;
    }
    if (holidaySet.has(toIsoDate(date))) {
      holidayDays += 1;
      return;
    }

    const dayHours = block.end - block.start;
    const isFirst = index === 0;
    const isLast = index === dates.length - 1;
    const from = isFirst && startHour !== null ? Math.max(startHour, block.start) : block.start;
    const to = isLast && endHour !== null ? Math.min(endHour, block.end) : block.end;
    const hours = Math.max(0, to - from);

    if (hours >= dayHours) fullDays += 1;
    else partialHours += hours;
  });

  fullDays += Math.floor(partialHours / dailyHours);

  return {
    fullDays,
    partialHours: round2(partialHours % dailyHours),
    restDays,
    holidayDays,
    dailyHours,
  };
};

module.exports = {
  DEFAULT_SCHEDULE,
  DEFAULT_WORKING_WEEKDAYS,
  computeRequestBreakdown,
  shiftDailyHours,
  withWeekend,
  workingDates,
  workHoursOn,
  workingWeekdays,
};
