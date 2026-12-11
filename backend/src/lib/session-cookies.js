const { AppError } = require('./app-error');
const config = require('../config');

const ACCESS = 'vm_access';
const REFRESH = 'vm_refresh';
const API_PATH = '/api/v1';
const AUTH_PATH = '/api/v1/auth';
const SECOND_MS = 1000;
const DAY_MS = 24 * 60 * 60 * SECOND_MS;
const UNSAFE_METHODS = new Set(['post', 'put', 'patch', 'delete']);

class SessionCookies {
  plugin() {
    return {
      name: 'session-cookies',
      register: (server) => {
        const definition = {
          isSecure: config.cookies.secure,
          isHttpOnly: true,
          isSameSite: config.cookies.sameSite,
          encoding: 'none',
          ignoreErrors: true,
          clearInvalid: true,
        };
        server.state(ACCESS, { ...definition, path: API_PATH });
        server.state(REFRESH, { ...definition, path: AUTH_PATH });
        server.ext('onPreAuth', (request, h) => this.bridge(request, h));
      },
    };
  }

  bridge(request, h) {
    const usesHeader = Boolean(request.headers.authorization);
    const accessToken = request.state[ACCESS];
    if (usesHeader || !(accessToken || request.state[REFRESH])) return h.continue;

    if (UNSAFE_METHODS.has(request.method) && !config.cors.origins.includes(request.headers.origin)) {
      throw new AppError('FORBIDDEN_ORIGIN', 'La petición no viene de un sitio autorizado');
    }
    if (accessToken) request.headers.authorization = `Bearer ${accessToken}`;
    return h.continue;
  }

  refreshTokenOf(request) {
    return request.payload?.refreshToken ?? request.state[REFRESH];
  }

  isBrowser(request) {
    return Boolean(request.headers.origin);
  }

  respond(request, h, { accessToken, refreshToken, persistent, ...body }) {
    h.state(ACCESS, accessToken, { ttl: persistent ? config.auth.accessTokenTtlSeconds * SECOND_MS : null });
    h.state(REFRESH, refreshToken, { ttl: persistent ? config.auth.refreshTokenTtlDays * DAY_MS : null });
    return this.isBrowser(request) ? body : { ...body, accessToken, refreshToken };
  }

  clear(h) {
    h.unstate(ACCESS);
    h.unstate(REFRESH);
  }
}

module.exports = new SessionCookies();
