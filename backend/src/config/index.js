const Joi = require('joi');
require('dotenv').config();

const GenericValidation = require('../lib/generic-validators');

const schema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  HOST: Joi.string().default('0.0.0.0'),
  PORT: Joi.number().port().default(3000),

  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().port().default(5432),
  DB_NAME: Joi.string().required(),
  DB_USER: Joi.string().required(),
  DB_PASSWORD: Joi.string().allow(''),

  JWT_SECRET: Joi.string().trim().required().when('NODE_ENV', { is: 'production', then: Joi.string().min(32) }),
  ACCESS_TOKEN_TTL_MINUTES: GenericValidation.positive(15),
  REFRESH_TOKEN_TTL_DAYS: GenericValidation.positive(7),
  PASSWORD_RESET_TTL_HOURS: GenericValidation.positive(1),
  COOKIE_SAME_SITE: Joi.string().valid('Lax', 'Strict', 'None').default('Lax'),
  MAIL_DRIVER: Joi.string().valid('log', 'resend').default('log'),
  MAIL_FROM: GenericValidation.text('Sistema de Vacaciones <onboarding@resend.dev>'),
  MAIL_TIMEOUT_MS: GenericValidation.positive(10000),
  MAIL_BRAND_COLOR: GenericValidation.hexColor('#0f3556'),
  MAIL_ACCENT_COLOR: GenericValidation.hexColor('#2563eb'),
  MAIL_BADGE_TEXT: GenericValidation.text('SV'),
  RESEND_API_URL: GenericValidation.text('https://api.resend.com/emails'),
  RESEND_API_KEY: Joi.string().trim().empty('').when('MAIL_DRIVER', { is: 'resend', then: Joi.required(), otherwise: Joi.optional() }),
  FRONTEND_URL: GenericValidation.text('http://localhost:5173'),
  PUBLIC_API_URL: GenericValidation.text('http://localhost:3000'),
  PASSWORD_RESET_PATH: GenericValidation.text('/restablecer-contrasena'),
  APP_NAME: GenericValidation.text('Sistema de Vacaciones'),
  API_DOCS_TITLE: GenericValidation.text('API Documentation System Vacation Management'),
  LOG_LEVEL: Joi.string().valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent').empty(''),

  SEED_PASSWORD: Joi.string().trim().empty(''),
  SEED_SUPERUSER_USERNAME: Joi.string().trim().empty(''),
  SEED_SUPERUSER_EMAIL: Joi.string().trim().email().empty(''),
  SEED_USER_USERNAME: Joi.string().trim().empty(''),
  SEED_USER_EMAIL: Joi.string().trim().email().empty(''),
  SEED_EMPLOYEES_FILE: GenericValidation.text('src/db/seed-data/jo-employees.json'),
  SEED_NOTICES_FILE: GenericValidation.text('src/db/seed-data/jo-notices.json'),
  MAX_FAILED_LOGIN_ATTEMPTS: GenericValidation.positive(5),
  LOCKOUT_MINUTES: GenericValidation.positive(15),
  MAX_FAILED_LOGINS_PER_IP: GenericValidation.positive(20),
  FAILED_LOGINS_WINDOW_MINUTES: GenericValidation.positive(15),
  MAX_RESET_REQUESTS_PER_EMAIL: GenericValidation.positive(3),
  MAX_RESET_REQUESTS_PER_IP: GenericValidation.positive(10),
  RESET_REQUESTS_WINDOW_MINUTES: GenericValidation.positive(60),
  API_DOCS_ENABLED: Joi.boolean().empty('').when('NODE_ENV', {
    is: 'production',
    then: Joi.boolean().default(false),
    otherwise: Joi.boolean().default(true),
  }),

  CORS_ORIGINS: GenericValidation.list(['http://localhost:5173']),
  TRUSTED_PROXIES: GenericValidation.ipList(),
  IPV4_MAPPED: GenericValidation.text('::ffff:'),

  SECRET_FIELDS: GenericValidation.list(['password', 'currentPassword', 'newPassword', 'token', 'refreshToken', 'temporaryPassword']),
  MAX_USER_AGENT_LENGTH: GenericValidation.positive(255),
  MAX_REQUEST_ID_LENGTH: GenericValidation.positive(64),
  EPSILON: GenericValidation.decimal(0.000001),

  ROLE_GLOBAL: GenericValidation.text('SUPERUSER'),
  ROLE_SCOPED: GenericValidation.text('USER'),
  ROLE_EMPLOYEE: GenericValidation.text('EMPLOYEE'),

  PASSWORD_SALT_ROUNDS: GenericValidation.positive(10),
  TOKEN_BYTES: GenericValidation.positive(32),
  TEMP_PASSWORD_ALPHABET: GenericValidation.text('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789').min(2),
  TEMP_PASSWORD_LENGTH: GenericValidation.positive(10),
  TEMP_PASSWORD_VALID_MONTHS: GenericValidation.positive(1),

  DEFAULT_DAILY_HOURS: GenericValidation.decimal(8),
  DEFAULT_CHECK_IN_HOUR: GenericValidation.positive(7).max(23),
  DEFAULT_WORKING_WEEKDAYS: GenericValidation.positive(6).max(7),
  EMPLOYEE_NUMBER_LENGTH: GenericValidation.positive(4),
  EMPLOYEE_MIN_AGE: GenericValidation.positive(15),
  EMPLOYEE_MAX_AGE: GenericValidation.positive(100),
  REMINDER_DAYS: GenericValidation.positive(30),
  FIRST_TRANSFER_YEAR: GenericValidation.positive(2024),
  TRANSFER_EVERY_YEARS: GenericValidation.positive(6),

  PAGE_SIZE_DEFAULT: GenericValidation.positive(20),
  PAGE_SIZE_MAX: GenericValidation.positive(100),
  PAGE_SIZE_EMPLOYEES: GenericValidation.positive(10),
  PAGE_SIZE_ROLE_PERMISSIONS: GenericValidation.positive(50),
  PAGE_SIZE_ROLE_PERMISSIONS_MAX: GenericValidation.positive(200),
  PASSWORD_MIN_LENGTH: GenericValidation.positive(8),
  PASSWORD_MAX_LENGTH: GenericValidation.positive(72),
  CALENDAR_MAX_RANGE_DAYS: GenericValidation.positive(62),
  DASHBOARD_UPCOMING_DAYS: GenericValidation.positive(30),
  DASHBOARD_MONTHS_BACK: GenericValidation.positive(6),
  DASHBOARD_LIST_LIMIT: GenericValidation.positive(4),
  DASHBOARD_MY_LIST_LIMIT: GenericValidation.positive(5),
  NOTIFICATIONS_LIST_LIMIT: GenericValidation.positive(20),
  NOTIFICATIONS_PENDING_LIMIT: GenericValidation.positive(10),

  TIME_ZONE: GenericValidation.timeZone('America/Mexico_City'),
  PDF_DEFAULT_PHONE: GenericValidation.text(''),
  PDF_MANAGER_NAME: GenericValidation.text('RECURSOS HUMANOS'),
  COMPANY_LOGO_MAX_BYTES: GenericValidation.positive(1048576),

  CSV_INCLUDE_BOM: GenericValidation.flag(true),
  INVALID_JSON_MESSAGE: GenericValidation.text('Invalid request payload JSON format'),
});

const { error, value: vars } = schema.validate(process.env, { abortEarly: false, allowUnknown: true });

if (error) {
  throw new Error(`Invalid environment variables: ${error.message}`);
}

const PLACEHOLDER_SECRET = /change[-_]?me|dev[-_]?secret|placeholder|example/i;
const HTTPS_ORIGIN = /^https:\/\/[^/*\s]+$/i;

const productionProblems = (values, env) =>
  [
    !env.DB_PASSWORD && 'DB_PASSWORD is required',
    PLACEHOLDER_SECRET.test(values.JWT_SECRET) && 'JWT_SECRET looks like a placeholder; use a random value',
    !env.FRONTEND_URL?.startsWith('https://') && 'FRONTEND_URL must be the public https address of the web app',
    !env.PUBLIC_API_URL?.startsWith('https://') && 'PUBLIC_API_URL must be the public https address of the API',
    !(env.CORS_ORIGINS && values.CORS_ORIGINS.every((origin) => HTTPS_ORIGIN.test(origin))) &&
      'CORS_ORIGINS must list the https origins of the web app, without wildcards',
    values.MAIL_DRIVER !== 'resend' && 'MAIL_DRIVER must be resend, otherwise no email is delivered',
  ].filter(Boolean);

if (vars.NODE_ENV === 'production') {
  const problems = productionProblems(vars, process.env);
  if (problems.length > 0) throw new Error(`Invalid production configuration: ${problems.join('; ')}`);
}

const HOUR_MS = 60 * 60 * 1000;
const LOG_LEVELS = { production: 'info', test: 'silent' };

module.exports = {
  env: vars.NODE_ENV,
  server: {
    host: vars.HOST,
    port: vars.PORT,
  },
  db: {
    host: vars.DB_HOST,
    port: vars.DB_PORT,
    database: vars.DB_NAME,
    user: vars.DB_USER,
    password: vars.DB_PASSWORD,
  },
  auth: {
    jwtSecret: vars.JWT_SECRET,
    accessTokenTtlSeconds: vars.ACCESS_TOKEN_TTL_MINUTES * 60,
    refreshTokenTtlDays: vars.REFRESH_TOKEN_TTL_DAYS,
    passwordResetTtlHours: vars.PASSWORD_RESET_TTL_HOURS,
    maxFailedLoginAttempts: vars.MAX_FAILED_LOGIN_ATTEMPTS,
    lockMinutes: vars.LOCKOUT_MINUTES,
    maxFailedLoginsPerIp: vars.MAX_FAILED_LOGINS_PER_IP,
    failedLoginsWindowMinutes: vars.FAILED_LOGINS_WINDOW_MINUTES,
    resetRequests: {
      perEmail: vars.MAX_RESET_REQUESTS_PER_EMAIL,
      perIp: vars.MAX_RESET_REQUESTS_PER_IP,
      windowMinutes: vars.RESET_REQUESTS_WINDOW_MINUTES,
    },
  },
  proxy: { trusted: vars.TRUSTED_PROXIES, ipv4Mapped: vars.IPV4_MAPPED },
  cors: { origins: vars.CORS_ORIGINS },
  cookies: { sameSite: vars.COOKIE_SAME_SITE, secure: vars.NODE_ENV === 'production' },
  app: { name: vars.APP_NAME, docsTitle: vars.API_DOCS_TITLE, docsEnabled: vars.API_DOCS_ENABLED, publicUrl: vars.PUBLIC_API_URL.replace(/\/+$/, '') },
  log: { level: vars.LOG_LEVEL ?? LOG_LEVELS[vars.NODE_ENV] ?? 'debug' },
  mail: {
    driver: vars.MAIL_DRIVER,
    from: vars.MAIL_FROM,
    timeoutMs: vars.MAIL_TIMEOUT_MS,
    resendApiUrl: vars.RESEND_API_URL,
    resendApiKey: vars.RESEND_API_KEY,
    frontendUrl: vars.FRONTEND_URL.replace(/\/+$/, ''),
    resetPath: vars.PASSWORD_RESET_PATH,
    brand: { name: vars.APP_NAME, color: vars.MAIL_BRAND_COLOR, accent: vars.MAIL_ACCENT_COLOR, badge: vars.MAIL_BADGE_TEXT },
  },
  seed: {
    password: vars.SEED_PASSWORD,
    superuser: { username: vars.SEED_SUPERUSER_USERNAME, email: vars.SEED_SUPERUSER_EMAIL },
    user: { username: vars.SEED_USER_USERNAME, email: vars.SEED_USER_EMAIL },
    employeesFile: vars.SEED_EMPLOYEES_FILE,
    noticesFile: vars.SEED_NOTICES_FILE,
  },
  audit: {
    secretFields: vars.SECRET_FIELDS,
    maxUserAgentLength: vars.MAX_USER_AGENT_LENGTH,
    maxRequestIdLength: vars.MAX_REQUEST_ID_LENGTH,
  },
  balance: { epsilon: vars.EPSILON },
  roles: {
    global: vars.ROLE_GLOBAL,
    scoped: vars.ROLE_SCOPED,
    employee: vars.ROLE_EMPLOYEE,
  },
  security: {
    saltRounds: vars.PASSWORD_SALT_ROUNDS,
    tokenBytes: vars.TOKEN_BYTES,
  },
  temporaryPassword: {
    alphabet: vars.TEMP_PASSWORD_ALPHABET,
    length: vars.TEMP_PASSWORD_LENGTH,
    validMonths: vars.TEMP_PASSWORD_VALID_MONTHS,
  },
  work: {
    defaultDailyHours: vars.DEFAULT_DAILY_HOURS,
    defaultCheckInHour: vars.DEFAULT_CHECK_IN_HOUR,
    defaultWorkingWeekdays: vars.DEFAULT_WORKING_WEEKDAYS,
    reminderDays: vars.REMINDER_DAYS,
  },
  employee: {
    numberLength: vars.EMPLOYEE_NUMBER_LENGTH,
    minAge: vars.EMPLOYEE_MIN_AGE,
    maxAge: vars.EMPLOYEE_MAX_AGE,
  },
  holidays: {
    firstTransferYear: vars.FIRST_TRANSFER_YEAR,
    transferEveryYears: vars.TRANSFER_EVERY_YEARS,
  },
  pagination: {
    defaultPageSize: vars.PAGE_SIZE_DEFAULT,
    maxPageSize: vars.PAGE_SIZE_MAX,
    employeesPageSize: vars.PAGE_SIZE_EMPLOYEES,
    rolePermissionsPageSize: vars.PAGE_SIZE_ROLE_PERMISSIONS,
    rolePermissionsMaxPageSize: vars.PAGE_SIZE_ROLE_PERMISSIONS_MAX,
  },
  passwordPolicy: {
    minLength: vars.PASSWORD_MIN_LENGTH,
    maxLength: vars.PASSWORD_MAX_LENGTH,
  },
  calendar: { maxRangeDays: vars.CALENDAR_MAX_RANGE_DAYS },
  dashboard: {
    upcomingDays: vars.DASHBOARD_UPCOMING_DAYS,
    monthsBack: vars.DASHBOARD_MONTHS_BACK,
    listLimit: vars.DASHBOARD_LIST_LIMIT,
    myListLimit: vars.DASHBOARD_MY_LIST_LIMIT,
  },
  notifications: {
    listLimit: vars.NOTIFICATIONS_LIST_LIMIT,
    pendingLimit: vars.NOTIFICATIONS_PENDING_LIMIT,
  },
  timeZone: vars.TIME_ZONE,
  pdf: {
    defaultPhone: vars.PDF_DEFAULT_PHONE,
    managerName: vars.PDF_MANAGER_NAME,
  },
  company: { logoMaxBytes: vars.COMPANY_LOGO_MAX_BYTES },
  csv: { bom: vars.CSV_INCLUDE_BOM ? '﻿' : '' },
  errors: { invalidJsonMessage: vars.INVALID_JSON_MESSAGE },
  time: { dayMs: 24 * HOUR_MS },
};
