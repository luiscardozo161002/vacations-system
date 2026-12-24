import { todayIso } from '../../utils/format';

const YEARS_BACK = 3;

const currentYear = () => Number(todayIso().slice(0, 4));

export const periodOptions = () => [
  { value: '', label: 'Todos los periodos' },
  ...Array.from({ length: YEARS_BACK + 2 }, (_, index) => currentYear() + 1 - index).map((year) => ({
    value: String(year),
    label: `Periodo ${year}`,
  })),
];

export const periodParams = (period: string) => (period ? { from: `${period}-01-01`, to: `${period}-12-31` } : {});
