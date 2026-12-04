const env = import.meta.env;

const positive = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const config = {
  apiBaseUrl: env.VITE_API_BASE_URL ?? (env.DEV ? 'http://localhost:3000' : ''),
  pageSize: positive(env.VITE_PAGE_SIZE, 10),
  catalogPageSize: positive(env.VITE_CATALOG_PAGE_SIZE, 100),
  passwordMinLength: positive(env.VITE_PASSWORD_MIN_LENGTH, 8),
  passwordMaxLength: positive(env.VITE_PASSWORD_MAX_LENGTH, 72),
  searchDelayMs: positive(env.VITE_SEARCH_DELAY_MS, 300),
  toastMs: positive(env.VITE_TOAST_MS, 3200),
  staleTimeMs: positive(env.VITE_STALE_TIME_MS, 30000),
  lftReformYear: positive(env.VITE_LFT_REFORM_YEAR, 2023),
  appName: env.VITE_APP_NAME || 'Sistema de Vacaciones',
  resetPasswordPath: env.VITE_RESET_PASSWORD_PATH || '/restablecer-contrasena',
  lockoutMinutes: positive(env.VITE_LOCKOUT_MINUTES, 15),
  notificationsRefreshMs: positive(env.VITE_NOTIFICATIONS_REFRESH_MS, 5 * 60 * 1000),
  settingsSaveDelayMs: positive(env.VITE_SETTINGS_SAVE_DELAY_MS, 600),
  globalSearch: {
    limit: positive(env.VITE_GLOBAL_SEARCH_LIMIT, 6),
    delayMs: positive(env.VITE_GLOBAL_SEARCH_DELAY_MS, 250),
  },
  employee: {
    numberLength: positive(env.VITE_EMPLOYEE_NUMBER_LENGTH, 4),
    minAge: positive(env.VITE_EMPLOYEE_MIN_AGE, 15),
    maxAge: positive(env.VITE_EMPLOYEE_MAX_AGE, 100),
  },
  roles: {
    global: env.VITE_ROLE_GLOBAL || 'SUPERUSER',
    scoped: env.VITE_ROLE_SCOPED || 'USER',
    employee: env.VITE_ROLE_EMPLOYEE || 'EMPLOYEE',
  },
};
