import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { VacationEntitlement } from '@vacations/sdk';
import { BalanceForm } from './BalanceForm';

const { update } = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock('../../../services/sdk', () => ({ sdk: { vacationEntitlements: { update } } }));

const balance: VacationEntitlement = {
  entitlement_id: 4,
  employee_id: 2,
  period_year: 2026,
  period_start: '2026-09-19',
  period_end: '2027-09-18',
  years_of_service: 1,
  rule_id: 1,
  total_days: 12,
  advanced_days: 0,
  used_days: 4,
  used_hours: 0,
  status: 'active',
  generated_at: '2026-09-19',
  employee_name: 'Maria Garcia Hernandez',
  employee_number: '0002',
  department_name: 'Explotacion',
  daily_hours: 8,
  available: { days: 8, hours: 0 },
};

const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;

const renderForm = () => {
  const onSaved = vi.fn();
  render(<BalanceForm balance={balance} onClose={vi.fn()} onSaved={onSaved} />);
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  return onSaved;
};

const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }));
  const dialog = await screen.findByRole('dialog', { name: 'Guardar cambios' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
};

describe('Ajuste de días de vacaciones', () => {
  it('abre en lectura hasta pulsar Editar', () => {
    render(<BalanceForm balance={balance} onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(field('Días usados').matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Guardar ajuste' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(field('Días usados').matches(':disabled')).toBe(false);
  });

  beforeEach(() => {
    vi.resetAllMocks();
    update.mockResolvedValue(balance);
  });

  it('al cambiar los usados recalcula los disponibles', () => {
    renderForm();

    fireEvent.change(field('Días usados'), { target: { value: '5' } });
    fireEvent.change(field('Horas usadas'), { target: { value: '2' } });

    expect(field('Días disponibles').value).toBe('6');
    expect(field('Horas disponibles').value).toBe('6');
  });

  it('al cambiar los disponibles recalcula los usados', () => {
    renderForm();

    fireEvent.change(field('Días disponibles'), { target: { value: '3' } });

    expect(field('Días usados').value).toBe('9');
  });

  it('guarda los días y horas usados', async () => {
    const onSaved = renderForm();

    fireEvent.change(field('Días usados'), { target: { value: '5' } });
    fireEvent.change(field('Horas usadas'), { target: { value: '2' } });
    await save();

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(4, { used_days: 5, used_hours: 2 });
  });

  it('no deja usar más días de los otorgados', async () => {
    renderForm();

    fireEvent.change(field('Días usados'), { target: { value: '13' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ajuste' }));

    expect(update).not.toHaveBeenCalled();
    expect(await screen.findByText('Los días usados no pueden pasar de los 12 días otorgados.')).toBeTruthy();
  });
});
