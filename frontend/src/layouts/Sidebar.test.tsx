import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Sidebar } from './Sidebar';

const { logout, auth } = vi.hoisted(() => ({ logout: vi.fn(), auth: { user: null as unknown } }));

vi.mock('../contexts/auth-context', () => ({ useAuth: () => ({ logout, can: () => true, user: auth.user }) }));

const renderSidebar = () =>
  render(
    <MemoryRouter>
      <Sidebar
        collapsed={false}
        mobileOpen={false}
        displayName="sysadmin"
        roleLabel="Superusuario"
        onNavigate={vi.fn()}
        onToggleCollapsed={vi.fn()}
        onOpenProfile={vi.fn()}
      />
    </MemoryRouter>,
  );

const userOf = (role: string, logos: (string | null)[]) => ({
  role: { role_code: role },
  branches: logos.map((company_logo) => ({ company_name: 'JUÁREZ DE ORIENTE', company_logo })),
});

describe('Sidebar', () => {
  beforeEach(() => {
    auth.user = null;
  });

  it('muestra el logo de la empresa del usuario', () => {
    auth.user = userOf('USER', ['https://logos/jo.png', 'https://logos/jo.png']);
    renderSidebar();

    expect(screen.getByRole('img', { name: 'JUÁREZ DE ORIENTE' }).getAttribute('src')).toBe('https://logos/jo.png');
  });

  it('el superusuario ve el logo por defecto', () => {
    auth.user = userOf('SUPERUSER', ['https://logos/jo.png']);
    renderSidebar();

    expect(screen.queryByRole('img')).toBeNull();
  });

  it('con sedes de empresas distintas o sin logo ve el logo por defecto', () => {
    auth.user = userOf('USER', ['https://logos/jo.png', 'https://logos/thh.png']);
    renderSidebar();
    expect(screen.queryByRole('img')).toBeNull();

    auth.user = userOf('USER', [null]);
    renderSidebar();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('muestra el nombre del sistema', () => {
    renderSidebar();

    expect(screen.getByText('Sistema de Vacaciones')).toBeTruthy();
  });

  it('pide confirmar antes de cerrar la sesión', () => {
    logout.mockReset();
    renderSidebar();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(screen.getByText('¿Estás seguro de querer salir del sistema?')).toBeTruthy();
    expect(logout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Salir' }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('si se cierra el aviso no se sale', () => {
    logout.mockReset();
    renderSidebar();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    expect(screen.queryByText('¿Estás seguro de querer salir del sistema?')).toBeNull();
    expect(logout).not.toHaveBeenCalled();
  });
});
