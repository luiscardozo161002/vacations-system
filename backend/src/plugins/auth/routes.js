const Boom = require('@hapi/boom');
const ApiRoutes = require('../../lib/api-routes');
const RateLimiter = require('../../lib/rate-limiter');
const auditLog = require('../../lib/audit');
const sessionCookies = require('../../lib/session-cookies');
const config = require('../../config');
const service = require('./service');
const schemas = require('./schemas');

const MINUTE_MS = 60 * 1000;

class AuthRoutes extends ApiRoutes {
  constructor(options) {
    super(options);
    this.schemas = options.schemas;
    const { perEmail, perIp, windowMinutes } = config.auth.resetRequests;
    this.failedLogins = new RateLimiter({
      name: 'login:ip',
      max: config.auth.maxFailedLoginsPerIp,
      windowMs: config.auth.failedLoginsWindowMinutes * MINUTE_MS,
    });
    this.resetsByIp = new RateLimiter({ name: 'reset:ip', max: perIp, windowMs: windowMinutes * MINUTE_MS });
    this.resetsByEmail = new RateLimiter({ name: 'reset:email', max: perEmail, windowMs: windowMinutes * MINUTE_MS });
  }

  routes() {
    return [
      this.loginRoute(),
      this.publicRoute('refresh', 'Exchange the refresh token for a new session', async (request, h) =>
        sessionCookies.respond(
          request,
          h,
          await this.service.refresh({ refreshToken: sessionCookies.refreshTokenOf(request) }, auditLog.requestContext(request))
        )
      ),
      this.logoutRoute(),
      this.publicRoute(
        'password-reset/request',
        'Email a password recovery link to the owner of an email address',
        (request) => this.requestPasswordReset(request),
        this.schemas.passwordResetRequest
      ),
      this.publicRoute(
        'password-reset/confirm',
        'Set a new password with the link received by email and revoke every session',
        (request) => this.service.confirmPasswordReset(request.payload, auditLog.requestContext(request)),
        this.schemas.passwordResetConfirm
      ),
      this.meRoute(),
      this.updateMeRoute(),
      this.changePasswordRoute(),
    ];
  }

  async login(request) {
    const context = auditLog.requestContext(request);
    if (!(await this.failedLogins.take(context.ip))) {
      throw Boom.tooManyRequests('Demasiados intentos fallidos desde esta red; intenta de nuevo en unos minutos');
    }

    try {
      const session = await this.service.login(request.payload, context);
      await this.failedLogins.refund(context.ip);
      return session;
    } catch (err) {
      if (err.code !== 'INVALID_CREDENTIALS') await this.failedLogins.refund(context.ip);
      throw err;
    }
  }

  async requestPasswordReset(request) {
    const context = auditLog.requestContext(request);
    const [byIp, byEmail] = await Promise.all([
      this.resetsByIp.take(context.ip),
      this.resetsByEmail.take(request.payload.email),
    ]);
    if (!byIp || !byEmail) {
      throw Boom.tooManyRequests('Ya pediste varios enlaces de recuperación; espera un rato antes de pedir otro');
    }
    return this.service.requestPasswordReset(request.payload, context);
  }

  loginRoute() {
    return this.route({
      method: 'POST',
      path: '/api/v1/auth/login',
      description: 'Log in with username and password and start the session cookies',
      permission: false,
      validate: { payload: this.schemas.login },
      handler: async (request, h) => sessionCookies.respond(request, h, await this.login(request)),
    });
  }

  publicRoute(name, description, handler, validation = this.schemas[name]) {
    return this.route({
      method: 'POST',
      path: `/api/v1/auth/${name}`,
      description,
      permission: false,
      validate: { payload: validation },
      handler,
    });
  }

  logoutRoute() {
    return this.route({
      method: 'POST',
      path: '/api/v1/auth/logout',
      description: 'Revoke the refresh token and clear the session cookies',
      permission: false,
      validate: { payload: this.schemas.logout },
      handler: async (request, h) => {
        await this.service.logout({ refreshToken: sessionCookies.refreshTokenOf(request) }, auditLog.requestContext(request));
        sessionCookies.clear(h);
        return h.response().code(204);
      },
    });
  }

  meRoute() {
    return this.route({
      method: 'GET',
      path: '/api/v1/auth/me',
      description: 'Get the current user with role, employee and permissions',
      handler: (request) => this.service.getMe(request.auth.credentials.user_id),
    });
  }

  updateMeRoute() {
    return this.route({
      method: 'PATCH',
      path: '/api/v1/auth/me',
      description: 'Update the current user username or email',
      validate: { payload: this.schemas.updateMe },
      handler: (request) => this.service.updateMe(request.auth.credentials.user_id, request.payload),
    });
  }

  changePasswordRoute() {
    return this.route({
      method: 'POST',
      path: '/api/v1/auth/me/password',
      description: 'Change the current user password and revoke every other session',
      validate: { payload: this.schemas.changePassword },
      handler: async (request, h) => {
        const persistent = await this.service.isPersistent(sessionCookies.refreshTokenOf(request));
        const session = await this.service.changePassword(
          request.auth.credentials.user_id,
          { ...request.payload, persistent },
          auditLog.requestContext(request)
        );
        return sessionCookies.respond(request, h, session);
      },
    });
  }
}

module.exports = new AuthRoutes({ name: 'auth', service, schemas }).plugin();
