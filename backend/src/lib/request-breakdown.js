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

const workingBlock = (schedule, date, skipSaturdays) => {
  const weekday = isoWeekday(date);
  if (skipSaturdays && weekday === SATURDAY) return null;
  const day = schedule.find((entry) => entry.day_of_week === weekday);
  if (!day || !day.is_working_day || !day.check_in_time || !day.check_out_time) return null;
  return { start: toHours(day.check_in_time), end: toHours(day.check_out_time) };
};

const toIsoDate = (date) => date.toISOString().slice(0, 10);

const workingDates = ({ schedule, startDate, endDate, holidays = [], skipSaturdays = false }) => {
  const holidaySet = new Set(holidays);
  return datesBetween(startDate, endDate)
    .filter((date) => workingBlock(schedule, date, skipSaturdays) && !holidaySet.has(toIsoDate(date)))
    .map(toIsoDate);
};

const clock = (time) => time.slice(0, 5);

const workHoursOn = ({ schedule, date, holidays = [] }) => {
  const day = schedule.find((entry) => entry.day_of_week === isoWeekday(new Date(`${date}T00:00:00Z`)));
  if (!day || !day.is_working_day || !day.check_in_time || !day.check_out_time || holidays.includes(date)) return null;
  return { start: clock(day.check_in_time), end: clock(day.check_out_time) };
};

const workingWeekdays = (schedule) =>
  schedule
    .filter((day) => day.is_working_day && day.check_in_time && day.check_out_time)
    .map((day) => day.day_of_week)
    .sort((a, b) => a - b);

const shiftDailyHours = (schedule) => {
  const firstWorkingDay = [...schedule]
    .sort((a, b) => a.day_of_week - b.day_of_week)
    .find((day) => day.is_working_day && day.check_in_time && day.check_out_time);
  if (!firstWorkingDay) return defaultDailyHours;
  return toHours(firstWorkingDay.check_out_time) - toHours(firstWorkingDay.check_in_time);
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
  skipSaturdays = false,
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
    const block = workingBlock(schedule, date, skipSaturdays);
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
  workingDates,
  workHoursOn,
  workingWeekdays,
};
