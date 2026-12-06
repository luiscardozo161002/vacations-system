const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { currentPeriod, openOrNextPeriod } = require('../src/lib/periods');

describe('currentPeriod', () => {
  it('en el año de ingreso el periodo empieza el día de ingreso y trae los días del primer año', () => {
    assert.deepEqual(currentPeriod('2027-03-22', '2027-03-22'), {
      yearsOfService: 1,
      start: '2027-03-22',
      end: '2027-12-11',
      reminderFrom: '2027-12-04',
    });
  });

  it('el año siguiente al ingreso vuelve a ser el primer año de antigüedad y luego sube uno por año', () => {
    assert.equal(currentPeriod('2027-03-22', '2028-01-01').yearsOfService, 1);
    assert.equal(currentPeriod('2027-03-22', '2029-01-01').yearsOfService, 2);
  });

  it('un ingreso posterior al año consultado no tiene periodo', () => {
    assert.equal(currentPeriod('2027-01-10', '2026-12-04'), null);
  });

  it('el periodo va del 1 de enero al 11 de diciembre', () => {
    assert.deepEqual(currentPeriod('2025-08-14', '2026-12-04'), {
      yearsOfService: 1,
      start: '2026-01-01',
      end: '2026-12-11',
      reminderFrom: '2026-12-04',
    });
  });

  it('el 1 de enero suma un año de antigüedad sin importar el día de ingreso', () => {
    assert.equal(currentPeriod('2025-08-14', '2026-12-31').yearsOfService, 1);
    assert.equal(currentPeriod('2025-08-14', '2027-01-01').yearsOfService, 2);
    assert.equal(currentPeriod('2025-12-30', '2027-01-01').yearsOfService, 2);
  });
});

describe('openOrNextPeriod', () => {
  it('durante el año devuelve el periodo vigente', () => {
    assert.equal(openOrNextPeriod('2025-08-14', '2026-12-11').end, '2026-12-11');
  });

  it('del 12 al 31 de diciembre devuelve el periodo del año siguiente, de enero a diciembre', () => {
    assert.deepEqual(openOrNextPeriod('2026-12-20', '2026-12-20'), {
      yearsOfService: 1,
      start: '2027-01-01',
      end: '2027-12-11',
      reminderFrom: '2027-12-04',
    });
    assert.equal(openOrNextPeriod('2025-08-14', '2026-12-31').start, '2027-01-01');
  });
});
