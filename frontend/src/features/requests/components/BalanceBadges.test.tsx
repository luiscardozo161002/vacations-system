import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { periodShares } from '../../../utils/balance';
import { BalanceBadges } from './BalanceBadges';

const balance = { dailyHours: 9, periodStart: '2026-01-25', periodEnd: '2027-01-24' };

describe('Días de vacaciones', () => {
  it('con días adelantados separa el periodo propio del siguiente y los usados no superan lo otorgado', () => {
    const shares = periodShares({ ...balance, total: 52, advanced: 26, used: { days: 31, hours: 0 } });

    expect(shares).toHaveLength(2);
    expect(shares[0]).toMatchObject({ year: '2026', granted: 26, used: { days: 26, hours: 0 }, available: { days: 0, hours: 0 } });
    expect(shares[1]).toMatchObject({
      year: '2027',
      start: '2027-01-25',
      end: '2028-01-24',
      granted: 26,
      used: { days: 5, hours: 0 },
      available: { days: 21, hours: 0 },
      advanced: true,
    });
  });

  it('las horas usadas pasan al periodo adelantado solo cuando se acaban las del propio', () => {
    const shares = periodShares({ ...balance, total: 24, advanced: 12, used: { days: 12, hours: 3 } });

    expect(shares[0].used).toEqual({ days: 12, hours: 0 });
    expect(shares[1].used).toEqual({ days: 0, hours: 3 });
  });

  it('con adelanto muestra un badge por periodo', () => {
    const shares = periodShares({ ...balance, total: 52, advanced: 26, used: { days: 31, hours: 0 } });
    render(<BalanceBadges shares={shares} />);

    expect(screen.getAllByText(/^Período/).map((badge) => badge.textContent)).toEqual(['Período 2027', 'Período 2026']);
    expect(screen.getByText('21 días')).toBeTruthy();
  });

  it('sin adelanto es un solo periodo y no muestra el badge', () => {
    const shares = periodShares({ ...balance, total: 26, advanced: 0, used: { days: 4, hours: 0 } });
    render(<BalanceBadges shares={shares} />);

    expect(shares).toHaveLength(1);
    expect(screen.queryByText(/Período/)).toBeNull();
    expect(screen.getByText('22 días')).toBeTruthy();
  });
});
