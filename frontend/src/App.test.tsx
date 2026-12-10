import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { SdkHttpError } from '@vacations/sdk';
import App from './App';
import { AuthProvider } from './contexts/AuthProvider';
import { queryClient } from './services/query-client';
import { employeeUser, hrUser } from './test/users';

const { auth, sessionEvents } = vi.hoisted(() => ({
  auth: {
    restore: vi.fn(),
    login: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
    requestPasswordReset: vi.fn(),
    confirmPasswordReset: vi.fn(),
  },
  sessionEvents: new EventTarget(),
}));

vi.mock('./services/sdk', async () => {
  const { sdkMock } = await import('./test/sdk-mock');
  return { sdk: sdkMock({ auth }), sessionEvents };
});

const renderApp = async (path = '/') => {
  window.history.pushState({}, '', path);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await act(async () => undefined);
  return view;
};

const menu = () => [...document.querySelectorAll('aside nav button')].map((item) => item.textContent?.trim());

const signIn = () => {
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'j.perez@jo.com.mx' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'Secreta2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
};

describe('Inicio de sesión', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.restore.mockResolvedValue(null);
    auth.logout.mockResolvedValue(undefined);
  });

  it('entra con correo y contraseña y muestra el menú del Trabajador', async () => {
    auth.login.mockResolvedValue({});
    auth.me.mockResolvedValue(employeeUser);
    await renderApp();

    signIn();

    await waitFor(() => expect(menu()).toEqual(['Dashboard', 'Solicitudes', 'Calendario', 'Días', 'Avisos', 'Configuración']));
    expect(auth.login).toHaveBeenCalledWith({ email: 'j.perez@jo.com.mx', password: 'Secreta2026', remember: true });
  });

  it('explica en español por qué no pudo entrar', async () => {
    auth.login.mockRejectedValueOnce(
      new SdkHttpError(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Usuario o contraseña incorrectos' } }),
    );
    auth.login.mockRejectedValueOnce(new SdkHttpError(423, { error: { code: 'ACCOUNT_LOCKED', message: 'Bloqueada' } }));
    await renderApp();

    signIn();
    expect(await screen.findByText('Correo o contraseña incorrectos.')).toBeTruthy();

    signIn();
    expect(await screen.findByText(/Tu cuenta está bloqueada por demasiados intentos fallidos/)).toBeTruthy();
    expect(auth.me).not.toHaveBeenCalled();
  });
});

describe('Sesión expirada', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('regresa al login con el aviso y vacía la caché', async () => {
    auth.restore.mockResolvedValue(hrUser);
    await renderApp('/dashboard');
    await waitFor(() => expect(menu()).toContain('Dashboard'));
    queryClient.setQueryData(['employees', 'active'], []);

    sessionEvents.dispatchEvent(new Event('expired'));

    expect(await screen.findByText('Tu sesión expiró. Vuelve a iniciar sesión.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy();
    await waitFor(() => expect(queryClient.getQueryCache().getAll()).toHaveLength(0));
  });
});

describe('Menú según el rol', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('RH ve la gestión y la organización, pero no la administración', async () => {
    auth.restore.mockResolvedValue(hrUser);
    await renderApp('/dashboard');

    await waitFor(() =>
      expect(menu()).toEqual([
        'Dashboard',
        'Trabajadores',
        'Solicitudes',
        'Calendario',
        'Días',
        'Avisos',
        'Departamentos',
        'Empresas',
        'Turnos y horarios',
        'Reglas de acumulación',
        'Configuración',
      ]),
    );
  });

  it('una URL sin permiso lleva al primer módulo permitido', async () => {
    auth.restore.mockResolvedValue(employeeUser);
    await renderApp('/usuarios');

    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
    expect(menu()).not.toContain('Usuarios');
  });
});

describe('Recuperación de contraseña', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.restore.mockResolvedValue(null);
  });

  it('pide el enlace por correo y regresa al inicio de sesión con el aviso', async () => {
    auth.requestPasswordReset.mockResolvedValue({ message: 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña' });
    await renderApp();

    fireEvent.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'j.perez@jo.com.mx' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));

    expect(await screen.findByText(/te enviamos un enlace para restablecer tu contraseña/)).toBeTruthy();
    expect(auth.requestPasswordReset).toHaveBeenCalledWith('j.perez@jo.com.mx');
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy();
  });

  it('abre el formulario desde el enlace del correo y guarda la nueva contraseña con su token', async () => {
    auth.confirmPasswordReset.mockResolvedValue({ message: 'Contraseña actualizada' });
    await renderApp('/restablecer-contrasena?token=abc123');

    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'ClaveNueva2026' } });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'ClaveNueva2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    expect(await screen.findByText('Contraseña actualizada')).toBeTruthy();
    expect(auth.confirmPasswordReset).toHaveBeenCalledWith({ token: 'abc123', newPassword: 'ClaveNueva2026' });
  });

  it('no envía nada si las contraseñas no coinciden', async () => {
    await renderApp('/restablecer-contrasena?token=abc123');

    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'ClaveNueva2026' } });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'OtraClave2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeTruthy();
    expect(auth.confirmPasswordReset).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor cuando el enlace venció', async () => {
    auth.confirmPasswordReset.mockRejectedValue(
      new SdkHttpError(401, { error: { code: 'INVALID_RESET_TOKEN', message: 'El enlace de restablecimiento no es válido o expiró' } }),
    );
    await renderApp('/restablecer-contrasena?token=viejo');

    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'ClaveNueva2026' } });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'ClaveNueva2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    expect(await screen.findByText('El enlace de restablecimiento no es válido o expiró')).toBeTruthy();
  });

  it('avisa cuando el enlace llega sin token', async () => {
    await renderApp('/restablecer-contrasena');

    expect(screen.getByText('Enlace no válido')).toBeTruthy();
  });
});
