import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Department, Employee, Shift } from '@vacations/sdk';
import { EmployeeForm } from './EmployeeForm';

const { create, update } = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));

vi.mock('../../../services/sdk', () => ({ sdk: { employees: { create, update } } }));

const departments = [
  { department_id: 1, department_name: 'Explotacion', branch_id: 5, branch_name: 'Hidalgo', branch_code: 'THH_HGO', company_id: 2, company_folio: 'THH', status: 'active' },
  { department_id: 3, department_name: 'Administracion', branch_id: 3, branch_name: 'Hidalgo', branch_code: 'JOR_HGO', company_id: 1, company_folio: 'JOR', status: 'active' },
] as Department[];
const shifts = [{ shift_id: 2, shift_name: 'Oficinas' }] as Shift[];

const employee = {
  employee_id: 7,
  employee_name: 'Juan Perez Lopez',
  employee_number: '0001',
  department_id: 1,
  shift_id: 2,
  start_date: '2025-08-01',
} as Employee;

const renderForm = (record: Employee | null) => {
  const onSaved = vi.fn();
  render(<EmployeeForm employee={record} departments={departments} shifts={shifts} onClose={vi.fn()} onSaved={onSaved} />);
  return onSaved;
};

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Alta de trabajador', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('no incluye el folio y filtra letras del número y números del nombre', () => {
    renderForm(null);

    expect(screen.queryByLabelText('Folio')).toBeNull();
    type('Número de trabajador', 'EMP-12345');
    type('Nombre completo', 'Luis 45');

    expect((screen.getByLabelText('Número de trabajador') as HTMLInputElement).value).toBe('1234');
    expect((screen.getByLabelText('Nombre completo') as HTMLInputElement).value).toBe('Luis ');
  });

  it('al enviar vacío muestra qué falló en cada campo y no llama a la API', () => {
    renderForm(null);

    fireEvent.click(screen.getByRole('button', { name: 'Crear trabajador' }));

    const messages = screen.getAllByRole('alert').map((alert) => alert.textContent);
    expect(messages).toContain('Escribe el nombre completo');
    expect(messages).toContain('Escribe el número de trabajador');
    expect(screen.getByLabelText('Nombre completo').getAttribute('aria-invalid')).toBe('true');
    expect(create).not.toHaveBeenCalled();
  });

  it('valida el correo y quita el error al corregirlo', () => {
    renderForm(null);
    type('Nombre completo', 'Laura Hernández');
    type('Número de trabajador', '1234');
    type('Correo electrónico', 'sin-arroba');
    fireEvent.click(screen.getByRole('button', { name: 'Crear trabajador' }));

    expect(screen.getByText(/correo electrónico no es válido/)).toBeTruthy();

    type('Correo electrónico', 'laura@empresa.com');
    expect(screen.queryByText(/correo electrónico no es válido/)).toBeNull();
  });

  it('con datos válidos crea al trabajador sin folio', async () => {
    create.mockResolvedValue({ employee_name: 'Laura Hernández' });
    const onSaved = renderForm(null);
    type('Nombre completo', 'Laura Hernández');
    type('Número de trabajador', '1234');
    fireEvent.click(screen.getByRole('button', { name: 'Crear trabajador' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Trabajador creado.', undefined));
    const payload = create.mock.calls[0][0];
    expect(payload).toMatchObject({ employee_name: 'Laura Hernández', employee_number: '1234', department_id: 1, shift_id: null });
    expect(payload).not.toHaveProperty('folio');
    expect(payload.birth_date).toBeUndefined();
  });

  it('el turno es opcional y se puede elegir de la lista', async () => {
    create.mockResolvedValue({ employee_name: 'Laura Hernández' });
    renderForm(null);
    type('Nombre completo', 'Laura Hernández');
    type('Número de trabajador', '1234');

    expect((screen.getByLabelText('Busca un turno...') as HTMLInputElement).value).toBe('Sin turno');

    fireEvent.focus(screen.getByLabelText('Busca un turno...'));
    fireEvent.click(screen.getByRole('option', { name: 'Oficinas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear trabajador' }));

    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({ shift_id: 2 });
  });
});

describe('Edición de trabajador', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('abre en solo lectura y se habilita con Editar', () => {
    renderForm(employee);

    expect(screen.getByLabelText('Nombre completo').matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    expect(screen.getByLabelText('Nombre completo').matches(':disabled')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  });

  it('muestra la fecha de nacimiento guardada y la conserva al guardar', async () => {
    update.mockResolvedValue({});
    renderForm({ ...employee, birth_date: '1992-03-14' });

    expect(screen.getByText('14/03/1992')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    type('Nombre completo', 'Juan Perez Lopez Jr');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar cambios' }).at(-1)!);

    await waitFor(() => expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ birth_date: '1992-03-14' })));
  });

  it('permite pasar al trabajador a otra empresa y sede eligiendo su departamento', async () => {
    update.mockResolvedValue({});
    renderForm(employee);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    expect((screen.getByLabelText('Busca una empresa...') as HTMLInputElement).value).toBe('THH');
    expect((screen.getByLabelText('Busca una sede...') as HTMLInputElement).value).toBe('Hidalgo (THH HGO)');

    fireEvent.focus(screen.getByLabelText('Busca una empresa...'));
    fireEvent.click(screen.getByRole('option', { name: 'JOR' }));

    expect((screen.getByLabelText('Busca un departamento...') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Busca una sede...') as HTMLInputElement).value).toBe('');

    fireEvent.focus(screen.getByLabelText('Busca un departamento...'));
    expect(screen.queryByRole('option', { name: 'Explotacion' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Administracion' }));

    expect((screen.getByLabelText('Busca una sede...') as HTMLInputElement).value).toBe('Hidalgo (JOR HGO)');

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar cambios' }).at(-1)!);

    await waitFor(() => expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ department_id: 3 })));
  });

  it('solo permite guardar cuando algo cambió y envía los datos', async () => {

    update.mockResolvedValue({});
    const onSaved = renderForm(employee);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    const save = screen.getByRole('button', { name: 'Guardar cambios' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    type('Nombre completo', 'Juan Perez Lopez Jr');
    expect(save.disabled).toBe(false);
    fireEvent.click(save);

    expect(update).not.toHaveBeenCalled();
    expect(screen.getByText('¿Guardar los cambios de Juan Perez Lopez?')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar cambios' }).at(-1)!);

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Trabajador actualizado.'));
    expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ employee_name: 'Juan Perez Lopez Jr', employee_number: '0001' }));
  });

  it('no guarda si un cambio deja un dato inválido', () => {
    renderForm(employee);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    type('Número de trabajador', '12');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.getByText(/exactamente 4 dígitos/)).toBeTruthy();
    expect(screen.queryByText(/¿Guardar los cambios/)).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });
});
