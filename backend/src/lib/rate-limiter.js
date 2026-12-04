const db = require('../db');

const HIT = `
  INSERT INTO rate_limits (key, hits, window_start)
  VALUES (:key, 1, now())
  ON CONFLICT (key) DO UPDATE SET
    hits = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => :seconds) THEN 1 ELSE rate_limits.hits + 1 END,
    window_start = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => :seconds) THEN now() ELSE rate_limits.window_start END
  RETURNING hits
`;

class RateLimiter {
  constructor({ name, max, windowMs }) {
    this.name = name;
    this.max = max;
    this.seconds = Math.ceil(windowMs / 1000);
  }

  keyFor(subject) {
    return `${this.name}:${String(subject).toLowerCase()}`.slice(0, 200);
  }

  async take(subject) {
    const { rows } = await db.raw(HIT, { key: this.keyFor(subject), seconds: this.seconds });
    return rows[0].hits <= this.max;
  }

  async refund(subject) {
    await db('rate_limits').where('key', this.keyFor(subject)).where('hits', '>', 0).decrement('hits', 1);
  }

  static purge(olderThanSeconds) {
    return db('rate_limits').whereRaw("window_start < now() - make_interval(secs => ?)", [olderThanSeconds]).del();
  }
}

module.exports = RateLimiter;
