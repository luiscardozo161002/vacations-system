const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { msUntilNextDay } = require('../src/lib/daily-schedule');

const HOUR_MS = 60 * 60 * 1000;

describe('msUntilNextDay', () => {
  it('espera hasta un segundo después de la medianoche de la zona horaria', () => {
    const noonInMexico = new Date('2027-03-14T18:00:00Z');

    assert.equal(msUntilNextDay('America/Mexico_City', noonInMexico), 12 * HOUR_MS + 1000);
  });

  it('usa la hora de la zona y no la del servidor', () => {
    const instant = new Date('2027-03-14T05:30:00Z');

    assert.equal(msUntilNextDay('America/Mexico_City', instant), 0.5 * HOUR_MS + 1000);
    assert.equal(msUntilNextDay('UTC', instant), 18.5 * HOUR_MS + 1000);
  });
});
