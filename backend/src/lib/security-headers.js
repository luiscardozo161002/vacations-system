const API_PREFIX = '/api/';

const API_HEADERS = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'cache-control': 'no-store',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

class SecurityHeaders {
  plugin() {
    return {
      name: 'security-headers',
      register: (server) =>
        server.ext('onPreResponse', (request, h) => {
          if (!request.path.startsWith(API_PREFIX)) return h.continue;

          const { response } = request;
          for (const [name, value] of Object.entries(API_HEADERS)) {
            if (!response.isBoom && name === 'cache-control' && response.headers[name]) continue;
            if (response.isBoom) response.output.headers[name] = value;
            else response.header(name, value);
          }
          return h.continue;
        }),
    };
  }
}

module.exports = new SecurityHeaders().plugin();
