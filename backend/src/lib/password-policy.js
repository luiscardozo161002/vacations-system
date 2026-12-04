const Joi = require('joi');
const config = require('../config');

const { minLength, maxLength } = config.passwordPolicy;
const BCRYPT_MAX_BYTES = 72;

const newPassword = () =>
  Joi.string()
    .min(minLength)
    .max(maxLength)
    .pattern(/[A-Za-z]/, 'letter')
    .pattern(/\d/, 'digit')
    .custom((value, helpers) => (Buffer.byteLength(value, 'utf8') > BCRYPT_MAX_BYTES ? helpers.error('string.max', { limit: maxLength }) : value))
    .messages({
      'string.empty': 'Escribe la contraseña',
      'string.min': `La contraseña necesita al menos ${minLength} caracteres`,
      'string.max': `La contraseña admite máximo ${maxLength} caracteres`,
      'string.pattern.name': 'La contraseña debe incluir al menos una letra y un número',
    });

module.exports = { newPassword };
