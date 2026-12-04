const Jwt = require('@hapi/jwt');

const repository = require('./repository');
const db = require('../../db');
const { AppError } = require('../../lib/app-error');
const password = require('../../lib/password');
const tokenGuard = require('../../lib/token-guard');
const opaqueTokens = require('../../lib/tokens');
const config = require('../../config');
const temporaryPassword = require('../../lib/temporary-password');
const mailer = require('../../lib/mailer');
const { emails } = require('../../lib/emails');

const addSeconds = (seconds) => new Date(Date.now() + seconds * 1000).toISOString();
const addMinutes = (minutes) => addSeconds(minutes * 60);
const addDays = (days) => addSeconds(days * 86400);

const inactiveAccount = () => new AppError('ACCOUNT_INACTIVE', 'El usuario no está activo');
const invalidRefreshToken = () => new AppError('INVALID_REFRESH_TOKEN', 'La sesión no es válida o expiró');
const invalidCurrentPassword = () => new AppError('INVALID_CURRENT_PASSWORD', 'La contraseña actual no es correcta');
const invalidResetToken = () => new AppError('INVALID_RESET_TOKEN', 'El enlace de restablecimiento no es válido o expiró');
const addHours = (hours) => addMinutes(hours * 60);

const accountLocked = () =>
  new AppError(
    'ACCOUNT_LOCKED',
    `La cuenta se bloqueó por demasiados intentos fallidos. Espera ${config.auth.lockMinutes} minutos o restablece tu contraseña`
  );

const invalidCredentials = () => new AppError('INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos');

class AuthService {
  constructor(repository) {
    this.repository = repository;
    this.dummyHash = password.hash(opaqueTokens.generate());
  }

  async issueAccessToken(user, trx) {
    const scope = await this.repository.findPermissionCodes(user.role_id, trx);
    const role = await this.repository.findRoleCode(user.role_id, trx);
    const branches = await this.repository.findBranches(user.user_id, trx);
    return Jwt.token.generate(
      {
        user_id: user.user_id,
        role_id: user.role_id,
        role,
        employee_id: user.employee_id,
        username: user.username,
        branch_ids: branches.map((branch) => branch.branch_id),
        token_version: await tokenGuard.versionOf(user.user_id, trx),
        scope,
      },
      { key: config.auth.jwtSecret, algorithm: 'HS256' },
      { ttlSec: config.auth.accessTokenTtlSeconds }
    );
  }

  async issueTokens(user, context, trx, persistent = true) {
    const accessToken = await this.issueAccessToken(user, trx);
    const refreshToken = opaqueTokens.generate();
    await this.repository.createSession(
      {
        user_id: user.user_id,
        refresh_token_hash: opaqueTokens.hash(refreshToken),
        ip_address: context.ip || null,
        user_agent: context.userAgent || null,
        expires_at: addDays(config.auth.refreshTokenTtlDays),
        persistent,
      },
      trx
    );
    return { accessToken, refreshToken, persistent, expiresIn: config.auth.accessTokenTtlSeconds };
  }

  async isPersistent(refreshToken) {
    const session = refreshToken && (await this.repository.findActiveSessionByHash(opaqueTokens.hash(refreshToken)));
    return session ? session.persistent : true;
  }

  async unlockIfLockExpired(user) {
    if (user.status !== 'locked') return;
    if (user.locked_until && new Date(user.locked_until) > new Date()) throw accountLocked();

    await this.repository.updateUser(user.user_id, { status: 'active', failed_login_attempts: 0, locked_until: null });
    user.status = 'active';
    user.failed_login_attempts = 0;
  }

  async rejectUnknownLogin(plainPassword, attemptedLogin, context) {
    await password.verify(plainPassword, await this.dummyHash);
    await this.repository.logAuditEvent(null, 'LOGIN_FAILED', { ...context, metadata: { attempted_login: attemptedLogin } });
    throw invalidCredentials();
  }

  async rejectInactiveLogin(user, plainPassword, context) {
    if (!(await password.verify(plainPassword, user.password_hash))) {
      await this.repository.logAuditEvent(user.user_id, 'LOGIN_FAILED', context);
      throw invalidCredentials();
    }
    throw inactiveAccount();
  }

  async login({ email, username, password: plainPassword, remember = false }, context) {
    const user = email ? await this.repository.findUserByEmail(email) : await this.repository.findUserByUsername(username);

    if (!user) await this.rejectUnknownLogin(plainPassword, email || username, context);

    await this.unlockIfLockExpired(user);
    if (user.status === 'inactive') await this.rejectInactiveLogin(user, plainPassword, context);

    const attempt = await this.repository.reserveLoginAttempt(user.user_id);
    if (!attempt) throw accountLocked();

    if (!(await password.verify(plainPassword, user.password_hash))) {
      await this.repository.logAuditEvent(user.user_id, 'LOGIN_FAILED', context);
      if (attempt.status === 'locked') throw accountLocked();
      throw invalidCredentials();
    }

    await this.repository.updateUser(user.user_id, {
      failed_login_attempts: 0,
      status: 'active',
      locked_until: null,
    });

    if (temporaryPassword.isExpired(user)) {
      await this.repository.logAuditEvent(user.user_id, 'LOGIN_FAILED', {
        ...context,
        metadata: { reason: 'temporary_password_expired' },
      });
      throw new AppError(
        'TEMPORARY_PASSWORD_EXPIRED',
        'Tu contraseña temporal venció. Pide a Recursos Humanos que te reenvíe el acceso.'
      );
    }

    await this.repository.updateUser(user.user_id, {
      last_login_at: new Date().toISOString(),
      last_login_ip: context.ip || null,
    });

    const tokens = await this.issueTokens(user, context, undefined, remember);
    await this.repository.logAuditEvent(user.user_id, 'LOGIN_SUCCESS', context);

    return {
      ...tokens,
      user: { user_id: user.user_id, username: user.username, email: user.email, role_id: user.role_id },
      must_change_password: user.must_change_password,
    };
  }

  async refresh({ refreshToken }, context) {
    const session = refreshToken && (await this.repository.findActiveSessionByHash(opaqueTokens.hash(refreshToken)));
    if (!session) throw invalidRefreshToken();

    return db.transaction(async (trx) => {
      const user = await this.repository.lockUser(session.user_id, trx);
      if (user?.status !== 'active') throw inactiveAccount();
      if (!(await this.repository.revokeSession(session.session_id, trx))) throw invalidRefreshToken();

      const tokens = await this.issueTokens(user, context, trx, session.persistent);
      await this.repository.logAuditEvent(user.user_id, 'TOKEN_REFRESH', context, trx);
      return tokens;
    });
  }

  async logout({ refreshToken }, context) {
    const session = refreshToken && (await this.repository.findActiveSessionByHash(opaqueTokens.hash(refreshToken)));
    if (session && (await this.repository.revokeSession(session.session_id))) {
      await this.repository.logAuditEvent(session.user_id, 'LOGOUT', context);
    }
  }

  async issueResetToken(user, context) {
    const company = await this.repository.companyOf(user.user_id);
    return db.transaction(async (trx) => {
      const current = await this.repository.lockUser(user.user_id, trx);
      if (current?.email !== user.email || current.status === 'inactive') return;

      const token = opaqueTokens.generate();
      await this.repository.invalidateResetTokensForUser(user.user_id, trx);
      await this.repository.createPasswordResetToken(
        {
          user_id: user.user_id,
          token_hash: opaqueTokens.hash(token),
          expires_at: addHours(config.auth.passwordResetTtlHours),
        },
        trx
      );
      await this.repository.logAuditEvent(user.user_id, 'PASSWORD_RESET_REQUESTED', context, trx);
      await mailer.send(
        emails.reset({
          user: current,
          company,
          hours: config.auth.passwordResetTtlHours,
          link: `${config.mail.frontendUrl}${config.mail.resetPath}?token=${token}`,
        })
      );
    });
  }

  async requestPasswordReset({ email }, context) {
    const user = await this.repository.findUserByEmail(email);
    if (user && mailer.canDeliver) {
      await this.issueResetToken(user, context).catch((err) => console.error('Could not send the reset link', err));
    }

    return { message: 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña' };
  }

  async confirmPasswordReset({ token, newPassword }, context) {
    const resetRow = await this.repository.findActiveResetTokenByHash(opaqueTokens.hash(token));
    if (!resetRow) throw invalidResetToken();

    const newHash = await password.hash(newPassword);
    return db.transaction(async (trx) => {
      const user = await this.repository.lockUser(resetRow.user_id, trx);
      if (!user || user.status === 'inactive') throw invalidResetToken();
      if (!(await this.repository.markResetTokenUsed(resetRow.token_id, trx))) throw invalidResetToken();

      await this.replacePassword(
        user.user_id,
        { password_hash: newHash, failed_login_attempts: 0, status: 'active', locked_until: null },
        trx
      );
      await this.repository.logAuditEvent(user.user_id, 'PASSWORD_RESET_COMPLETED', context, trx);
      return { message: 'Contraseña actualizada' };
    });
  }

  async replacePassword(userId, fields, trx) {
    await this.repository.updateUser(
      userId,
      { must_change_password: false, temporary_password_expires_at: null, ...fields },
      trx
    );
    await this.repository.invalidateResetTokensForUser(userId, trx);
    await this.repository.revokeAllSessionsForUser(userId, trx);
  }

  async getMe(userId) {
    const row = await this.repository.findProfile(userId);
    if (!row) throw new AppError('USER_NOT_FOUND', 'El usuario no existe');

    const [permissions, branches] = await Promise.all([
      this.repository.findPermissionCodes(row.role_id),
      this.repository.branchesOf(row),
    ]);

    return {
      user_id: row.user_id,
      username: row.username,
      email: row.email,
      status: row.status,
      last_login_at: row.last_login_at,
      review_actions: row.review_actions,
      must_change_password: row.must_change_password,
      temporary_password_expires_at: row.temporary_password_expires_at,
      role: { role_id: row.role_id, role_code: row.role_code, description: row.role_description },
      employee: row.employee_id
        ? {
            employee_id: row.employee_id,
            employee_number: row.employee_number,
            employee_name: row.employee_name,
            department_id: row.department_id,
            shift_id: row.shift_id,
          }
        : null,
      branches,
      permissions,
    };
  }

  async updateMe(userId, { currentPassword, ...changes }) {
    const user = await this.repository.findUserById(userId);
    if (!user) throw new AppError('USER_NOT_FOUND', 'El usuario no existe');

    if (changes.email && changes.email.toLowerCase() !== user.email.toLowerCase()) {
      if (!currentPassword) {
        throw new AppError('CURRENT_PASSWORD_REQUIRED', 'Escribe tu contraseña actual para cambiar el correo');
      }
      if (!(await password.verify(currentPassword, user.password_hash))) throw invalidCurrentPassword();
    }

    await this.repository.updateProfile(userId, changes);
    return this.getMe(userId);
  }

  async changePassword(userId, { currentPassword, newPassword, persistent }, context) {
    const user = await this.repository.findUserById(userId);
    if (!user) throw new AppError('USER_NOT_FOUND', 'El usuario no existe');

    if (!(await password.verify(currentPassword, user.password_hash))) throw invalidCurrentPassword();

    const newHash = await password.hash(newPassword);
    return db.transaction(async (trx) => {
      const current = await this.repository.lockUser(userId, trx);
      if (current?.status !== 'active') throw inactiveAccount();
      if (current.password_hash !== user.password_hash) throw invalidCurrentPassword();

      await this.replacePassword(userId, { password_hash: newHash }, trx);
      const tokens = await this.issueTokens(current, context, trx, persistent);
      await this.repository.logAuditEvent(userId, 'PASSWORD_CHANGED', context, trx);
      return tokens;
    });
  }
}

module.exports = new AuthService(repository);
