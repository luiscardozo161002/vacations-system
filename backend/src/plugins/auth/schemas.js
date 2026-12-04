'use strict';

const Joi = require('joi');
const config = require('../../config');
const { newPassword } = require('../../lib/password-policy');

const { maxLength } = config.passwordPolicy;

const login = Joi.object({
  email: Joi.string().email().max(120),
  username: Joi.string().max(50),
  password: Joi.string().max(maxLength).required(),
})
  .xor('email', 'username')
  .unknown(false);

const refresh = Joi.object({
  refreshToken: Joi.string().required(),
}).unknown(false);

const logout = Joi.object({
  refreshToken: Joi.string().required(),
}).unknown(false);

const passwordResetRequest = Joi.object({
  email: Joi.string().email().max(120).required(),
}).unknown(false);

const passwordResetConfirm = Joi.object({
  token: Joi.string().max(200).required(),
  newPassword: newPassword().required(),
}).unknown(false);

const updateMe = Joi.object({
  username: Joi.string().max(50),
  email: Joi.string().email().max(120),
  currentPassword: Joi.string().max(maxLength),
})
  .or('username', 'email')
  .unknown(false);

const changePassword = Joi.object({
  currentPassword: Joi.string().max(maxLength).required(),
  newPassword: newPassword().required(),
}).unknown(false);

module.exports = {
  login,
  refresh,
  logout,
  passwordResetRequest,
  passwordResetConfirm,
  updateMe,
  changePassword,
};
