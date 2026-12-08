require('./env');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { currentPeriod, openOrNextPeriod } = require('../src/lib/periods');

describe('currentPeriod', () => {
  it('no abre periodo a quien aún no cumple su primer año', () => {
    assert.equal(currentPeriod('2026-03-22', '2026-03-22'), null);
    assert.equal(currentPeriod('2026-03-22', '2027-03-21'), null);
  });

  it('abre el periodo el día del primer aniversario y dura hasta el día anterior al siguiente', () => {
    assert.deepEqual(currentPeriod('2026-03-22', '2027-03-22'), {
      yearsOfService: 1,
      start: '2027-03-22',
      end: '2028-03-21',
      reminderFrom: '2028-02-20',
    });
  });

  it('suma un año de antigüedad en cada aniversario y no antes', () => {
    assert.equal(currentPeriod('2024-08-14', '2027-08-13').yearsOfService, 2);
    assert.equal(currentPeriod('2024-08-14', '2027-08-14').yearsOfService, 3);
    assert.equal(currentPeriod('2024-08-14', '2028-08-14').yearsOfService, 4);
  });

  it('quien ingresó un 29 de febrero cumple años el 28 de febrero cuando el año no es bisiesto', () => {
    assert.equal(currentPeriod('2024-02-29', '2027-02-27').yearsOfService, 2);
    assert.equal(currentPeriod('2024-02-29', '2027-02-28').start, '2027-02-28');
    assert.equal(currentPeriod('2024-02-29', '2028-02-29').start, '2028-02-29');
  });

  it('el aviso de vencimiento empieza un mes antes del fin del periodo', () => {
    assert.equal(currentPeriod('2025-08-14', '2026-12-04').reminderFrom, '2027-07-14');
  });
});

describe('openOrNextPeriod', () => {
  it('devuelve el periodo vigente cuando ya cumplió su primer año', () => {
    assert.equal(openOrNextPeriod('2025-08-14', '2026-12-04').start, '2026-08-14');
  });

  it('antes del primer año devuelve el periodo que abrirá en su primer aniversario', () => {
    assert.deepEqual(openOrNextPeriod('2026-12-20', '2026-12-20'), {
      yearsOfService: 1,
      start: '2027-12-20',
      end: '2028-12-19',
      reminderFrom: '2028-11-19',
    });
  });
});
