const db = require('../db');

class TokenGuard {
  async isValid({ user_id: userId, token_version: version }) {
    const user = await db('users').where('user_id', userId).first('status', 'token_version');
    return Boolean(user) && user.status !== 'inactive' && user.token_version === version;
  }

  async versionOf(userId, trx = db) {
    const user = await trx('users').where('user_id', userId).first('token_version');
    return user.token_version;
  }

  revoke(userId, trx = db) {
    return trx('users').where('user_id', userId).increment('token_version', 1);
  }
}

module.exports = new TokenGuard();
