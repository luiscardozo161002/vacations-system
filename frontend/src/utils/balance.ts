import type { DaysAndHours, NoticePreview, VacationEntitlement } from '@vacations/sdk';
import { nextPeriod } from './calendar';

const EPSILON = 0.001;

const round = (value: number) => Math.round(value * 100) / 100;

const toAmount = (totalHours: number, dailyHours: number): DaysAndHours => {
  const clamped = Math.max(0, totalHours);
  const days = Math.floor((clamped + EPSILON) / dailyHours);
  return { days, hours: round(clamped - days * dailyHours) };
};

export interface PeriodShare {
  start: string;
  end: string;
  year: string;
  granted: number;
  used: DaysAndHours;
  available: DaysAndHours;
  advanced: boolean;
}

interface BalanceInput {
  total: number;
  advanced: number;
  used: DaysAndHours;
  dailyHours: number;
  periodStart: string;
  periodEnd: string;
}

export const periodShares = ({ total, advanced, used, dailyHours, periodStart, periodEnd }: BalanceInput): PeriodShare[] => {
  const usedHours = used.days * dailyHours + used.hours;
  const ownHours = (total - advanced) * dailyHours;
  const ownUsed = Math.min(usedHours, ownHours);

  const own: PeriodShare = {
    start: periodStart,
    end: periodEnd,
    year: periodStart.slice(0, 4),
    granted: total - advanced,
    used: toAmount(ownUsed, dailyHours),
    available: toAmount(ownHours - ownUsed, dailyHours),
    advanced: false,
  };
  if (advanced === 0) return [own];

  const next = nextPeriod(periodEnd);
  const advancedUsed = usedHours - ownUsed;
  return [
    own,
    {
      start: next.start,
      end: next.end,
      year: next.start.slice(0, 4),
      granted: advanced,
      used: toAmount(advancedUsed, dailyHours),
      available: toAmount(advanced * dailyHours - advancedUsed, dailyHours),
      advanced: true,
    },
  ];
};

export const entitlementShares = (balance: VacationEntitlement) =>
  periodShares({
    total: balance.total_days,
    advanced: balance.advanced_days,
    used: { days: balance.used_days, hours: balance.used_hours },
    dailyHours: balance.daily_hours,
    periodStart: balance.period_start,
    periodEnd: balance.period_end,
  });

export const previewShares = (balance: NonNullable<NoticePreview['balance']>, dailyHours: number) =>
  periodShares({
    total: balance.total_days,
    advanced: balance.advanced_days,
    used: balance.used,
    dailyHours,
    periodStart: balance.period_start,
    periodEnd: balance.period_end,
  });
