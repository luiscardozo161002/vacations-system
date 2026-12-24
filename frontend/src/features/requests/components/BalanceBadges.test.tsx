import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BalanceBadges } from './BalanceBadges';

const base = { used: { days: 26, hours: 0 }, available: { days: 26, hours: 0 }, periodEnd: '2027-02-28' };

describe('Días de vacaciones', () => {
  it('con días adelantados muestra solo los otorgados del periodo y de qué periodo se toman los adelantados', () => {
    render(<BalanceBadges {...base} total={52} advanced={26} />);

    expect(screen.queryByText('Adelantados')).toBeNull();
    expect(screen.getAllByText('26 días')).toHaveLength(3);
    expect(screen.getByText('Período 2027')).toBeTruthy();
  });

  it('sin adelanto muestra el total y no menciona otro periodo', () => {
    render(<BalanceBadges {...base} total={26} advanced={0} />);

    expect(screen.queryByText(/Período/)).toBeNull();
  });
});
