import { afterEach, describe, expect, it, vi } from 'vitest';

const loadConfig = async () => {
  vi.resetModules();
  return (await import('./index')).config;
};

afterEach(() => vi.unstubAllEnvs());

describe('config', () => {
  it('usa los valores por defecto cuando no hay variables', async () => {
    vi.stubEnv('VITE_PAGE_SIZE', '');
    vi.stubEnv('VITE_ROLE_GLOBAL', '');

    const config = await loadConfig();

    expect(config.pageSize).toBe(10);
    expect(config.catalogPageSize).toBe(100);
    expect(config.passwordMinLength).toBe(8);
    expect(config.roles).toEqual({ global: 'SUPERUSER', scoped: 'USER', employee: 'EMPLOYEE' });
  });

  it('conserva los valores de negocio y de interfaz por defecto', async () => {
    const config = await loadConfig();

    expect(config.appName).toBe('Sistema de Vacaciones');
    expect(config.resetPasswordPath).toBe('/restablecer-contrasena');
    expect(config.lockoutMinutes).toBe(15);
    expect(config.notificationsRefreshMs).toBe(300000);
    expect(config.settingsSaveDelayMs).toBe(600);
    expect(config.globalSearch).toEqual({ limit: 6, delayMs: 250 });
    expect(config.employee).toEqual({ numberLength: 4, minAge: 15, maxAge: 100 });
  });

  it('lee los valores nuevos desde el entorno', async () => {
    vi.stubEnv('VITE_APP_NAME', 'Vacaciones Demo');
    vi.stubEnv('VITE_EMPLOYEE_NUMBER_LENGTH', '6');
    vi.stubEnv('VITE_GLOBAL_SEARCH_LIMIT', '10');

    const config = await loadConfig();

    expect(config.appName).toBe('Vacaciones Demo');
    expect(config.employee.numberLength).toBe(6);
    expect(config.globalSearch.limit).toBe(10);
  });

  it('lee las variables de entorno', async () => {
    vi.stubEnv('VITE_PAGE_SIZE', '25');
    vi.stubEnv('VITE_ROLE_GLOBAL', 'ROOT');
    vi.stubEnv('VITE_API_BASE_URL', 'http://api.test');

    const config = await loadConfig();

    expect(config.pageSize).toBe(25);
    expect(config.roles.global).toBe('ROOT');
    expect(config.apiBaseUrl).toBe('http://api.test');
  });

  it('acepta una URL vacía para llamar a la API en el mismo origen', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');

    const config = await loadConfig();

    expect(config.apiBaseUrl).toBe('');
  });

  it('ignora un número inválido', async () => {
    vi.stubEnv('VITE_PAGE_SIZE', '0');
    vi.stubEnv('VITE_TOAST_MS', '3s');

    const config = await loadConfig();

    expect(config.pageSize).toBe(10);
    expect(config.toastMs).toBe(3200);
  });
});
