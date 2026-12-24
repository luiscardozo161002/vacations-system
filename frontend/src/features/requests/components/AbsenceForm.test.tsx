import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Employee, Notice, NoticePreview, Reason } from '@vacations/sdk';
import { nextWeekday } from '../../../utils/calendar';
import { todayIso } from '../../../utils/format';
import { AbsenceForm } from './AbsenceForm';

const { preview, create, update, advance, allowed } = vi.hoisted(() => ({
  preview: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  advance: vi.fn(),
  allowed: new Set<string>(),
}));

vi.mock('../../../services/sdk', () => ({ sdk: { notices: { preview, create, update }, vacationEntitlements: { advance } } }));
vi.mock('../../../contexts/auth-context', () => ({ useAuth: () => ({ can: (permission: string) => allowed.has(permission) }) }));

const vacation: Reason = {
  reason_id: 1,
  description: 'Vacaciones',
  requires_approval: true,
  affects_vacation_balance: true,
  status: 'active',
};

const withoutBalance: NoticePreview = {
  work_hours: { start: '07:00', end: '15:00' },
  busy_hours: [],
  working_weekdays: [1, 2, 3, 4, 5, 6],
  breakdown: { days: 5, hours: 0, rest_days: 2, holidays: 0, daily_hours: 8 },
  affects_balance: true,
  balance: {
    entitlement_id: 3,
    period_start: '2026-03-01',
    period_end: '2027-02-28',
    total_days: 12,
    advanced_days: 0,
    used: { days: 10, hours: 0 },
    available: { days: 2, hours: 0 },
    remaining: { days: -3, hours: 0 },
  },
  error: { code: 'INSUFFICIENT_BALANCE', message: 'No tienes días suficientes' },
};

const renderForm = () => {
  const onSaved = vi.fn();
  render(
    <AbsenceForm
      title="Nueva solicitud"
      submitLabel="Enviar solicitud"
      reasons={[vacation]}
      employee={{ employee_id: 1, employee_name: 'Juan Perez Lopez' }}
      onClose={vi.fn()}
      onSaved={onSaved}
    />,
  );
  return onSaved;
};

describe('Solicitud por horas', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    allowed.clear();
    preview.mockResolvedValue({ ...withoutBalance, error: null });
  });

  it('con saldo insuficiente y permiso ofrece adelantar los días del siguiente periodo y vuelve a calcular', async () => {
    allowed.add('balances:advance');
    preview.mockResolvedValueOnce(withoutBalance).mockResolvedValue({ ...withoutBalance, error: null });
    advance.mockResolvedValue({ advanced_days: 15 });
    renderForm();

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Tomar los días del siguiente periodo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Adelantar días' }));

    await waitFor(() => expect(advance).toHaveBeenCalledWith(3));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
  });

  it('cancelar la confirmación no adelanta nada', async () => {
    allowed.add('balances:advance');
    preview.mockResolvedValue(withoutBalance);
    renderForm();

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Tomar los días del siguiente periodo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(advance).not.toHaveBeenCalled();
  });

  it('sin el permiso no ofrece adelantar días', async () => {
    preview.mockResolvedValue(withoutBalance);
    renderForm();

    await screen.findByText(/excede los días de vacaciones disponibles/);
    expect(screen.queryByRole('checkbox', { name: 'Tomar los días del siguiente periodo' })).toBeNull();
  });

  it('si los días ya se habilitaron no vuelve a mostrar el checkbox', async () => {
    allowed.add('balances:advance');
    preview.mockResolvedValue({ ...withoutBalance, balance: { ...withoutBalance.balance!, advanced_days: 15 } });
    renderForm();

    await screen.findByText(/excede los días de vacaciones disponibles/);
    expect(screen.queryByRole('checkbox', { name: 'Tomar los días del siguiente periodo' })).toBeNull();
  });

  it('con saldo suficiente tampoco muestra el checkbox', async () => {
    allowed.add('balances:advance');
    renderForm();

    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('checkbox', { name: 'Tomar los días del siguiente periodo' })).toBeNull();
  });

  it('por omisión pide el día de hoy, o el siguiente laborable, con el sábado sin habilitar', async () => {
    renderForm();

    await waitFor(() =>
      expect(preview).toHaveBeenLastCalledWith(
        expect.objectContaining({ absence_start_date: nextWeekday(todayIso()), absence_end_date: nextWeekday(todayIso()), include_saturday: false, include_sunday: false }),
        expect.anything(),
      ),
    );
  });

  it('las horas se pueden elegir siempre, también con el rango de varios días', async () => {
    renderForm();
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));

    expect((screen.getByRole('checkbox', { name: 'Solo unas horas del día' }) as HTMLButtonElement).hasAttribute('data-disabled')).toBe(false);
  });

  it('con horas pide un solo día y ofrece las horas del turno de ese día', async () => {
    renderForm();
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('checkbox', { name: 'Solo unas horas del día' }));

    expect(screen.getByLabelText('Día de la ausencia')).toBeTruthy();
    expect(screen.getByText('Horario del turno ese día: 07:00 a 15:00.')).toBeTruthy();
    expect(screen.getByLabelText('Horario de la ausencia').textContent).toContain('07:00 – 08:00');

    fireEvent.click(screen.getByLabelText('Horario de la ausencia'));
    fireEvent.click(screen.getByRole('button', { name: '09:00' }));
    fireEvent.click(screen.getByRole('button', { name: '11:00' }));
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));

    expect(screen.getByLabelText('Horario de la ausencia').textContent).toContain('09:00 – 11:00');
    await waitFor(() =>
      expect(preview).toHaveBeenLastCalledWith(
        expect.objectContaining({ absence_start_time: '09:00', absence_end_time: '11:00' }),
        expect.anything(),
      ),
    );
  });

  it('las horas que ya se tomaron ese día quedan bloqueadas y la propuesta empieza en la primera libre', async () => {
    preview.mockResolvedValue({ ...withoutBalance, error: null, busy_hours: [{ start: '07:00', end: '12:00' }] });
    renderForm();
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('checkbox', { name: 'Solo unas horas del día' }));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));

    expect(screen.getByLabelText('Horario de la ausencia').textContent).toContain('12:00 – 13:00');

    fireEvent.click(screen.getByLabelText('Horario de la ausencia'));
    expect(screen.getByText('Ya tomadas ese día: 07:00 a 12:00.')).toBeTruthy();
    expect((screen.getByRole('button', { name: '09:00' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '13:00' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('si el turno del día ya está cubierto avisa y no deja enviar', async () => {
    preview.mockResolvedValue({ ...withoutBalance, error: null, busy_hours: [{ start: '07:00', end: '15:00' }] });
    renderForm();
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('checkbox', { name: 'Solo unas horas del día' }));

    expect(await screen.findByText(/Ese día ya no tiene horas libres/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Enviar solicitud' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
describe('Solicitud que excede el saldo', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('muestra el faltante y no deja enviarla', async () => {
    preview.mockResolvedValue(withoutBalance);
    const onSaved = renderForm();

    await waitFor(() => expect(preview).toHaveBeenCalledWith(
      expect.objectContaining({ employee_id: 1, reason_id: 1 }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    ));
    const submit = screen.getByRole('button', { name: 'Enviar solicitud' }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(true));
    const breakdown = screen.getByRole('alert').textContent ?? '';
    expect(breakdown).toContain('Esta solicitud excede los días de vacaciones disponibles.');
    expect(breakdown).toContain('Usados');
    expect(breakdown).toContain('10 días');
    expect(breakdown).toContain('Disponibles');
    expect(breakdown).toContain('2 días');

    fireEvent.submit(submit.closest('form')!);

    expect(create).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(await screen.findByText('No tienes días suficientes')).toBeTruthy();
  });

  it('con saldo suficiente la envía', async () => {
    preview.mockResolvedValue({ ...withoutBalance, error: null });
    create.mockResolvedValue({});
    const onSaved = renderForm();

    const submit = screen.getByRole('button', { name: 'Enviar solicitud' }) as HTMLButtonElement;
    await waitFor(() => expect(preview).toHaveBeenCalled());
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ employee_id: 1, reason_id: 1, remarks: null }));
  });
});

const approvedNotice: Notice = {
  notice_id: 31,
  employee_id: 4,
  kind: 'notice',
  status: 'approved',
  reason_id: 1,
  absence_start_date: '2027-12-12',
  absence_end_date: '2027-12-12',
  absence_start_time: '09:00:00',
  absence_end_time: '11:00:00',
  remarks: 'CITA MEDICA',
  include_saturday: false,
  include_sunday: false,
  days_taken: 0,
  hours_taken: 2,
  entitlement_id: 3,
  created_by: 9,
  approved_by: 9,
  approved_at: '2026-12-01',
  request_date: '2026-12-01',
  employee_name: 'Maria Garcia Hernandez',
  employee_number: '0004',
  department_name: 'Explotacion',
  reason_description: 'Vacaciones',
};

describe('Edición de un aviso', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    preview.mockResolvedValue({ ...withoutBalance, error: null });
  });

  const renderEdit = () => {
    const onSaved = vi.fn();
    render(
      <AbsenceForm
        title="Editar aviso"
        submitLabel="Guardar cambios"
        reasons={[vacation]}
        notice={approvedNotice}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );
    return onSaved;
  };

  it('abre con los datos del aviso y calcula sin contar el propio aviso', async () => {
    renderEdit();

    await waitFor(() =>
      expect(preview).toHaveBeenLastCalledWith(
        expect.objectContaining({
          employee_id: 4,
          reason_id: 1,
          absence_start_date: '2027-12-12',
          absence_end_date: '2027-12-12',
          absence_start_time: '09:00',
          absence_end_time: '11:00',
          ignore_notice_id: 31,
        }),
        expect.anything(),
      ),
    );
    expect((screen.getByLabelText('Trabajador') as HTMLInputElement).value).toBe('Maria Garcia Hernandez');
    expect((screen.getByLabelText('Observaciones') as HTMLTextAreaElement).value).toBe('CITA MEDICA');
  });

  it('guarda las nuevas horas con las fechas y el motivo, con el mismo trabajador', async () => {
    update.mockResolvedValue({});
    const onSaved = renderEdit();
    await waitFor(() => expect(preview).toHaveBeenCalled());

    fireEvent.click(screen.getByLabelText('Horario de la ausencia'));
    fireEvent.click(screen.getByRole('button', { name: '10:00' }));
    fireEvent.click(screen.getByRole('button', { name: '12:00' }));
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(create).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      31,
      expect.objectContaining({
        reason_id: 1,
        absence_start_date: '2027-12-12',
        absence_end_time: '12:00',
        absence_start_time: '10:00',
        remarks: 'CITA MEDICA',
      }),
    );
    expect(update.mock.calls[0][1]).toHaveProperty('employee_id', 4);
    expect(update.mock.calls[0][1]).not.toHaveProperty('ignore_notice_id');
  });

  it('con la lista de trabajadores, el trabajador se puede cambiar al editar', async () => {
    update.mockResolvedValue({});
    const onSaved = vi.fn();
    render(
      <AbsenceForm
        title="Editar aviso"
        submitLabel="Guardar cambios"
        reasons={[vacation]}
        employees={[
          { employee_id: 4, employee_number: '0004', employee_name: 'Maria Garcia Hernandez' },
          { employee_id: 9, employee_number: '0009', employee_name: 'Luis Soto Rivera' },
        ] as Employee[]}
        notice={approvedNotice}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );
    await waitFor(() => expect(preview).toHaveBeenCalled());
    const worker = screen.getByRole('combobox', { name: /Buscar trabajador/ }) as HTMLInputElement;
    expect(worker.value).toBe('0004 · Maria Garcia Hernandez');

    fireEvent.focus(worker);
    fireEvent.click(await screen.findByRole('option', { name: '0009 · Luis Soto Rivera' }));
    await waitFor(() => expect(preview).toHaveBeenLastCalledWith(expect.objectContaining({ employee_id: 9 }), expect.anything()));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(31, expect.objectContaining({ employee_id: 9 }));
  });
});