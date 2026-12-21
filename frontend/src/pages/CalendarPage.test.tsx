import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import type { Calendar } from '@vacations/sdk';
import { queryClient } from '../services/query-client';
import { reasonHue } from '../utils/calendar';
import { CalendarPage } from './CalendarPage';

const { get, companies, branches, departments, can } = vi.hoisted(() => ({
  get: vi.fn(),
  companies: vi.fn(),
  branches: vi.fn(),
  departments: vi.fn(),
  can: vi.fn(),
}));

vi.mock('../services/sdk', () => ({
  sdk: { calendar: { get }, companies: { list: companies }, branches: { list: branches }, departments: { list: departments } },
}));
vi.mock('../contexts/auth-context', () => ({ useAuth: () => ({ can }) }));

const page = (data: unknown[]) => ({ data, pagination: { page: 1, pageSize: 100, total: data.length, totalPages: 1 } });

const absence = (notice_id: number, employee_id: number, employee_name: string, status: 'approved' | 'pending', reason_id = 5, reason_description = 'Vacaciones') => ({
  notice_id,
  employee_id,
  employee_name,
  department_name: 'Explotacion',
  reason_id,
  reason_description,
  kind: 'request' as const,
  status,
  absence_start_date: '2026-11-03',
  absence_end_date: '2026-11-03',
  absence_start_time: null,
  absence_end_time: null,
  dates: ['2026-11-03'],
});

const calendar: Calendar = {
  from: '2026-11-01',
  to: '2026-11-30',
  holidays: [],
  absences: [absence(1, 1, 'Juan Perez', 'approved'), absence(2, 2, 'Maria Garcia', 'pending', 1, 'Permiso Personal'), absence(3, 3, 'Luis Soto', 'approved')],
};

const renderPage = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/calendario?mes=2026-11']}>
        <CalendarPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('CalendarPage', () => {
  beforeEach(() => {
    queryClient.clear();
    get.mockReset();
    get.mockResolvedValue(calendar);
    can.mockReturnValue(true);
    companies.mockResolvedValue(page([{ company_id: 2, company_name: 'Transportes', color: '#16a34a' }]));
    branches.mockResolvedValue(page([{ branch_id: 5, company_id: 2, code: 'THH_PUE', branch_name: 'Puebla', color: null, company_color: '#16a34a' }]));
    departments.mockResolvedValue(page([]));
  });

  it('filtra el calendario por la sede elegida', async () => {
    renderPage();
    await screen.findByText('Juan');
    expect(get).toHaveBeenLastCalledWith(expect.objectContaining({ company_id: undefined, branch_id: undefined }), expect.anything());

    fireEvent.click(screen.getByRole('button', { name: 'Empresa, sede y departamento' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Expandir Transportes' }));
    fireEvent.click(screen.getByText('THH PUE · Puebla'));

    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(expect.objectContaining({ company_id: 2, branch_id: 5 }), expect.anything()),
    );
  });

  it('no ofrece el filtro de organización a quien no administra departamentos', async () => {
    can.mockReturnValue(false);
    renderPage();
    await screen.findByText('Juan');

    expect(screen.queryByRole('button', { name: 'Empresa, sede y departamento' })).toBeNull();
  });

  it('pinta a cada persona con el color de su motivo de ausencia', async () => {
    renderPage();

    const hueOf = (name: string) => screen.getByText(name).style.getPropertyValue('--hue');
    await screen.findByText('Juan');

    expect(hueOf('Juan')).toBe(String(reasonHue(5)));
    expect(hueOf('Luis')).toBe(hueOf('Juan'));
    expect(hueOf('Maria')).toBe(String(reasonHue(1)));
    expect(hueOf('Maria')).not.toBe(hueOf('Juan'));
  });

  it('muestra una leyenda con los motivos del mes y su color', async () => {
    renderPage();
    await screen.findByText('Juan');

    const legend = screen.getByLabelText('Motivos de ausencia');

    expect(legend.textContent).toBe('Permiso PersonalVacaciones');
    expect((legend.children[1] as HTMLElement).style.getPropertyValue('--hue')).toBe(String(reasonHue(5)));
  });
  it('marca las solicitudes pendientes con borde punteado y lo dice en su título', async () => {
    renderPage();

    const pending = await screen.findByText('Maria');
    const approved = screen.getByText('Juan');

    expect(pending.className).toContain('border-dashed');
    expect(pending.title).toContain('pendiente de aprobación');
    expect(approved.className).not.toContain('border-dashed');
  });

  it('distingue el sábado y el domingo por su fondo', async () => {
    renderPage();
    await screen.findByText('Juan');

    expect(screen.getByText('Sáb').className).toContain('text-warning-fg');
    expect(screen.getByText('Dom').className).toContain('text-danger-fg');
    expect(screen.getByText('Lun').className).not.toContain('text-warning-fg');
  });
});

describe('reasonHue', () => {
  it('da un color distinto a cada motivo y es estable', () => {
    const hues = Array.from({ length: 8 }, (_, index) => reasonHue(index + 1));

    expect(reasonHue(5)).toBe(reasonHue(5));
    expect(new Set(hues).size).toBe(hues.length);
  });
});