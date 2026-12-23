import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { SdkHttpError, type Notice } from '@vacations/sdk';
import { AbsenceDetail } from './AbsenceDetail';
import { Toaster } from '../../../components/organisms/Toaster';
import { queryClient } from '../../../services/query-client';
import { hrUser } from '../../../test/users';

const { approve, reject, preview, pdf } = vi.hoisted(() => ({ approve: vi.fn(), reject: vi.fn(), preview: vi.fn(), pdf: vi.fn() }));

vi.mock('../../../services/sdk', () => ({ sdk: { notices: { approve, reject, preview, pdf } } }));

const pendingRequest: Notice = {
  notice_id: 7,
  employee_id: 2,
  kind: 'request',
  status: 'pending',
  reason_id: 1,
  absence_start_date: '2027-06-01',
  absence_end_date: '2027-06-02',
  absence_start_time: null,
  absence_end_time: null,
  remarks: null,
  include_saturday: false,
  include_sunday: false,
  days_taken: 2,
  hours_taken: 0,
  entitlement_id: null,
  created_by: 9,
  approved_by: null,
  approved_at: null,
  request_date: '2026-11-13',
  employee_name: 'Maria Garcia Hernandez',
  employee_number: '0002',
  department_name: 'Explotacion',
  reason_description: 'Vacaciones',
};

const can = (permission: string) => hrUser.permissions.includes(permission);

const renderDetail = (notice: Notice = pendingRequest, allows: (permission: string) => boolean = can, onEdit = vi.fn()) => {
  const onChanged = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <><AbsenceDetail notice={notice} user={hrUser} can={allows} onClose={vi.fn()} onChanged={onChanged} onEdit={onEdit} /><Toaster /></>
    </QueryClientProvider>,
  );
  return onChanged;
};

const canEdit = (permission: string) => can(permission) || permission === 'notices:update';

describe('Revisión de una solicitud', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    preview.mockReturnValue(new Promise(() => {}));
  });

  it('el cálculo previo no cuenta la propia solicitud como cruce de fechas', async () => {
    renderDetail();

    await waitFor(() => expect(preview).toHaveBeenCalled());
    expect(preview.mock.calls[0][0]).toMatchObject({ employee_id: 2, ignore_notice_id: 7 });
  });

  it('muestra las observaciones del aviso con su título', () => {
    renderDetail({ ...pendingRequest, remarks: 'FIN DE PERIODO VACACIONAL 2026' });

    expect(screen.getByText('Observaciones')).toBeTruthy();
    expect(screen.getByText('FIN DE PERIODO VACACIONAL 2026')).toBeTruthy();
  });

  it('RH la aprueba', async () => {
    approve.mockResolvedValue({ ...pendingRequest, status: 'approved' });
    const onChanged = renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(approve).toHaveBeenCalledWith(7);
    expect(await screen.findByText('Solicitud de Maria Garcia Hernandez aprobada.')).toBeTruthy();
  });

  it('RH la rechaza después de confirmar', async () => {
    reject.mockResolvedValue({ ...pendingRequest, status: 'rejected' });
    const onChanged = renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
    expect(reject).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Rechazar solicitud' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rechazar' }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(reject).toHaveBeenCalledWith(7);
    expect(await screen.findByText('Solicitud de Maria Garcia Hernandez rechazada.')).toBeTruthy();
  });

  it('si la API la rechaza, muestra el motivo y no la da por resuelta', async () => {
    approve.mockRejectedValue(
      new SdkHttpError(422, { error: { code: 'INSUFFICIENT_BALANCE', message: 'No tienes días suficientes' } }),
    );
    const onChanged = renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));

    expect(await screen.findByText('No tienes días suficientes')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('sin permiso de revisión no hay botones para aprobar ni rechazar', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <><AbsenceDetail notice={pendingRequest} user={hrUser} can={() => false} onClose={vi.fn()} onChanged={vi.fn()} onEdit={vi.fn()} /><Toaster /></>
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rechazar' })).toBeNull();
  });
});

describe('Edición de un aviso', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    preview.mockReturnValue(new Promise(() => {}));
  });

  it('quien puede editar avisos ve el botón y abre la edición del aviso', () => {
    const onEdit = vi.fn();
    renderDetail(pendingRequest, canEdit, onEdit);

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    expect(onEdit).toHaveBeenCalledWith(pendingRequest);
  });

  it('un aviso aprobado también se puede editar', () => {
    pdf.mockReturnValue(new Promise(() => {}));
    renderDetail({ ...pendingRequest, status: 'approved' }, canEdit);

    expect(screen.getByRole('button', { name: 'Editar' })).toBeTruthy();
  });

  it('un aviso cancelado o rechazado ya no se edita', () => {
    renderDetail({ ...pendingRequest, status: 'cancelled' }, canEdit);

    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  });

  it('sin permiso de edición no aparece el botón', () => {
    renderDetail();

    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  });
});

describe('Cancelar un aviso aprobado', () => {
  const started: Notice = { ...pendingRequest, status: 'approved', absence_start_date: '2026-01-05', absence_end_date: '2026-01-05' };
  const superuser = { ...hrUser, role: { ...hrUser.role, role_code: 'SUPERUSER' } };

  beforeEach(() => {
    vi.resetAllMocks();
    preview.mockReturnValue(new Promise(() => {}));
    pdf.mockReturnValue(new Promise(() => {}));
  });

  const renderAs = (user: typeof hrUser, notice: Notice) =>
    render(
      <QueryClientProvider client={queryClient}>
        <AbsenceDetail notice={notice} user={user} can={can} onClose={vi.fn()} onChanged={vi.fn()} onEdit={vi.fn()} />
      </QueryClientProvider>,
    );

  it('RH no puede cancelar un aviso cuya ausencia ya empezó', () => {
    renderAs(hrUser, started);

    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  });

  it('el Superusuario sí puede cancelarlo', () => {
    renderAs(superuser, started);

    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
  });

  it('RH cancela un aviso que aún no empieza', () => {
    renderAs(hrUser, { ...started, absence_start_date: '2099-01-05', absence_end_date: '2099-01-05' });

    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
  });
});

describe('Vista previa del PDF', () => {
  const approved: Notice = { ...pendingRequest, status: 'approved' };
  const createObjectURL = vi.fn();
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    preview.mockReturnValue(new Promise(() => {}));
    createObjectURL.mockReturnValue('blob:aviso-7');
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  });

  it('un aviso aprobado muestra su PDF sin descargarlo', async () => {
    pdf.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
    renderDetail(approved);

    const frame = await screen.findByTitle('Vista previa del PDF');

    expect(pdf).toHaveBeenCalledWith(7);
    expect(frame.getAttribute('src')).toBe('blob:aviso-7');
  });

  it('si el PDF no se puede cargar lo avisa', async () => {
    pdf.mockRejectedValue(new SdkHttpError(500, { error: { code: 'INTERNAL', message: 'No se pudo generar el PDF' } }));
    renderDetail(approved);

    expect(await screen.findByText('No se pudo generar el PDF')).toBeTruthy();
  });

  it('libera el PDF al cerrar el detalle', async () => {
    pdf.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <AbsenceDetail notice={approved} user={hrUser} can={can} onClose={vi.fn()} onChanged={vi.fn()} onEdit={vi.fn()} />
      </QueryClientProvider>,
    );
    await screen.findByTitle('Vista previa del PDF');

    unmount();

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:aviso-7');
  });

  it('una solicitud pendiente no tiene PDF que mostrar', () => {
    renderDetail();

    expect(screen.queryByTitle('Vista previa del PDF')).toBeNull();
    expect(pdf).not.toHaveBeenCalled();
  });
});