const Joi = require('joi');
const config = require('../config');
const temporaryPassword = require('../lib/temporary-password');
const employeeAccess = require('../plugins/employees/access');

const ADMIN_ROLES = [config.roles.global, config.roles.scoped];

const schema = Joi.object({
  email: Joi.string().trim().lowercase().email().max(120).required(),
  username: Joi.string().trim().lowercase().min(3).max(50),
  role: Joi.string().valid(...ADMIN_ROLES).required(),
  branches: Joi.array().items(Joi.string().trim()).default([]),
});

const validate = (input) => {
  const { error, value } = schema.validate(input);
  if (error) throw new Error(error.message);
  if (value.role === config.roles.scoped && value.branches.length === 0) {
    throw new Error(`The role ${config.roles.scoped} needs at least one branch code`);
  }
  return value;
};

const branchIdsOf = async (knex, codes) => {
  const found = await knex('branches').whereIn('code', codes).select('branch_id', 'code');
  const missing = codes.filter((code) => !found.some((branch) => branch.code === code));
  if (missing.length > 0) throw new Error(`Unknown branch codes: ${missing.join(', ')}`);
  return found.map((branch) => branch.branch_id);
};

const createAdminAccount = async (knex, input) => {
  const { email, username, role, branches } = validate(input);

  if (await knex('users').whereILike('email', email).first('user_id')) throw new Error(`The email ${email} is already registered`);
  if (username && (await knex('users').whereILike('username', username).first('user_id'))) {
    throw new Error(`The username ${username} is already registered`);
  }

  const { role_id: roleId } = await knex('roles').where('role_code', role).first('role_id');
  const branchIds = await branchIdsOf(knex, branches);
  const { plain, fields } = await temporaryPassword.issue();

  const [user] = await knex('users')
    .insert({
      role_id: roleId,
      username: username ?? (await employeeAccess.availableUsername(email, knex)),
      email,
      ...fields,
    })
    .returning(['user_id', 'username', 'email', 'temporary_password_expires_at']);

  if (branchIds.length > 0) {
    await knex('user_branches').insert(branchIds.map((branch_id) => ({ user_id: user.user_id, branch_id })));
  }

  return { user: { ...user, role, branches }, temporaryPassword: plain };
};

module.exports = { createAdminAccount };
