const Boom = require('@hapi/boom');

const NULL_BYTE = '\u0000';

const hasNullByte = (value) => {
  if (typeof value === 'string') return value.includes(NULL_BYTE);
  if (Buffer.isBuffer(value)) return false;
  if (value && typeof value === 'object') return Object.entries(value).some(([key, item]) => hasNullByte(key) || hasNullByte(item));
  return false;
};

module.exports = {
  name: 'null-byte-guard',
  register: (server) =>
    server.ext('onPostAuth', (request, h) => {
      if ([request.query, request.payload, request.params].some(hasNullByte)) {
        throw Boom.badRequest('El texto contiene caracteres no permitidos', { validation: true });
      }
      return h.continue;
    }),
};
