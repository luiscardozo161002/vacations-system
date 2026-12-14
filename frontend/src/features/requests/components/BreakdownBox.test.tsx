import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { NoticePreview } from '@vacations/sdk';
import { BreakdownBox } from './BreakdownBox';

const preview = (overrides: Partial<NoticePreview>): NoticePreview =>
  ({
    breakdown: { days: 0, hours: 0, rest_days: 0, holidays: 0, daily_hours: 8 },
    affects_balance: true,
    balance: null,
    error: null,
    ...overrides,
  }) as NoticePreview;

describe('BreakdownBox', () => {
  it('no dice "Vas a tomar: 0 días" cuando el problema es que no hay días laborables', () => {
    render(
      <BreakdownBox
        preview={preview({ error: { code: 'NO_WORKING_DAYS', message: 'Las fechas elegidas caen en días de descanso del turno' } })}
        placeholder=""
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe('Las fechas elegidas caen en días de descanso del turno.');
  });

  it('explica el problema y cuánto se tomaría cuando sí hay días', () => {
    render(
      <BreakdownBox
        preview={preview({
          breakdown: { days: 2, hours: 0, rest_days: 0, holidays: 0, daily_hours: 8 },
          error: { code: 'OUTSIDE_PERIOD', message: 'Las fechas deben caer dentro del periodo vigente' },
        })}
        placeholder=""
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain('Vas a tomar: 2 días');
  });

  it('solo dice los días que se van a tomar, sin repetir los de descanso del rango', () => {
    render(
      <BreakdownBox
        preview={preview({ breakdown: { days: 7, hours: 0, rest_days: 2, holidays: 1, daily_hours: 8 } })}
        placeholder=""
      />,
    );

    expect(screen.getByRole('status').textContent).toBe('Vas a tomar: 7 días.');
  });

  it('muestra el aviso de horas incompletas que llega sin desglose', () => {
    render(
      <BreakdownBox
        preview={preview({
          breakdown: null,
          error: { code: 'INCOMPLETE_HOURS', message: 'Escribe la hora de inicio y la de fin, o quita las dos' },
        })}
        placeholder=""
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe('Escribe la hora de inicio y la de fin, o quita las dos');
  });
});
