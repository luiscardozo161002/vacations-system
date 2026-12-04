const Hapi = require('@hapi/hapi');
const Boom = require('@hapi/boom');
const Jwt = require('@hapi/jwt');
const Inert = require('@hapi/inert');
const Vision = require('@hapi/vision');
const HapiSwagger = require('hapi-swagger');
const HapiPino = require('hapi-pino');
const config = require('./config');
const pkg = require('../package.json');

require('./db');
const errorHandler = require('./lib/error-handler');
const securityHeaders = require('./lib/security-headers');
const nullByteGuard = require('./lib/null-byte-guard');
const sessionCookies = require('./lib/session-cookies');
const tokenGuard = require('./lib/token-guard');
const auditLog = require('./lib/audit');
const { VALIDATION_MESSAGES } = require('./lib/validation-messages');
const healthPlugin = require('./plugins/health/routes');
const employeesPlugin = require('./plugins/employees/routes');
const departmentsPlugin = require('./plugins/departments/routes');
const shiftsPlugin = require('./plugins/shifts/routes');
const companyPlugin = require('./plugins/company/routes');
const branchesPlugin = require('./plugins/branches/routes');
const reasonsPlugin = require('./plugins/reasons/routes');
const rolesPlugin = require('./plugins/roles/routes');
const permissionsPlugin = require('./plugins/permissions/routes');
const rolePermissionsPlugin = require('./plugins/role-permissions/routes');
const vacationAccrualRulesPlugin = require('./plugins/vacation-accrual-rules/routes');
const vacationEntitlementsPlugin = require('./plugins/vacation-entitlements/routes');
const noticesPlugin = require('./plugins/notices/routes');
const calendarPlugin = require('./plugins/calendar/routes');
const dashboardPlugin = require('./plugins/dashboard/routes');
const notificationsPlugin = require('./plugins/notifications/routes');
const userSettingsPlugin = require('./plugins/user-settings/routes');
const usersPlugin = require('./plugins/users/routes');
const authAuditLogPlugin = require('./plugins/auth-audit-log/routes');
const authPlugin = require('./plugins/auth/routes');

class ApiServer {
  constructor(config) {
    this.config = config;
  }

  swaggerOptions() {
    return {
      info: {
        title: this.config.app.docsTitle,
        version: pkg.version,
      },
      grouping: 'tags',
      securityDefinitions: {
        jwt: { type: 'apiKey', name: 'Authorization', in: 'header' },
      },
      security: [{ jwt: [] }],
    };
  }

  loggerOptions() {
    return {
      level: this.config.log.level,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
      ignorePaths: ['/api/v1/health'],
      ...(this.config.env === 'development' && {
        transport: {
          target: 'pino-pretty',
          options: { singleLine: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname,req,res,responseTime' },
        },
      }),
    };
  }

  createHapiServer() {
    return Hapi.server({
      host: this.config.server.host,
      port: this.config.server.port,
      routes: {
        security: {
          hsts: { maxAge: 31536000, includeSubDomains: true },
          xframe: 'deny',
          noSniff: true,
          referrer: 'no-referrer',
        },
        cors: { origin: this.config.cors.origins, credentials: true },
        validate: {
          options: {
            messages: VALIDATION_MESSAGES,
            errors: { wrap: { label: false, array: false } },
          },
          failAction: (_request, _h, err) => {
            throw Boom.badRequest(err.message, { validation: true });
          },
        },
      },
    });
  }

  registerAuth(server) {
    server.auth.strategy('jwt', 'jwt', {
      keys: this.config.auth.jwtSecret,
      verify: { aud: false, iss: false, sub: false, maxAgeSec: this.config.auth.accessTokenTtlSeconds },
      validate: async (artifacts) => {
        const payload = artifacts.decoded.payload;
        return (await tokenGuard.isValid(payload)) ? { isValid: true, credentials: payload } : { isValid: false };
      },
    });
    server.auth.default('jwt');
  }

  async create() {
    const server = this.createHapiServer();

    await server.register({ plugin: HapiPino, options: this.loggerOptions() });
    await server.register(Jwt);
    this.registerAuth(server);

    await server.register([
      Inert,
      Vision,
      ...(this.config.app.docsEnabled ? [{ plugin: HapiSwagger, options: this.swaggerOptions() }] : []),
      auditLog.plugin(),
      securityHeaders,
      nullByteGuard,
      sessionCookies.plugin(),
      errorHandler,
      healthPlugin,
      employeesPlugin,
      departmentsPlugin,
      shiftsPlugin,
      companyPlugin,
      branchesPlugin,
      reasonsPlugin,
      rolesPlugin,
      permissionsPlugin,
      rolePermissionsPlugin,
      vacationAccrualRulesPlugin,
      vacationEntitlementsPlugin,
      noticesPlugin,
      calendarPlugin,
      dashboardPlugin,
      notificationsPlugin,
      userSettingsPlugin,
      usersPlugin,
      authAuditLogPlugin,
      authPlugin,
    ]);

    return server;
  }
}

module.exports = () => new ApiServer(config).create();
