import { describe, expect, it } from 'vitest';
import { todayIso } from '../../utils/format';
import { periodOptions, periodParams } from './period-filter';

describe('Filtro por periodo', () => {
  it('ofrece todos los periodos y los años desde el siguiente hacia atrás', () => {
    const year = Number(todayIso().slice(0, 4));
    const options = periodOptions();

    expect(options[0]).toEqual({ value: '', label: 'Todos los periodos' });
    expect(options[1]).toEqual({ value: String(year + 1), label: `Periodo ${year + 1}` });
    expect(options.at(-1)?.value).toBe(String(year - 3));
  });

  it('un periodo se pide como el rango del año completo', () => {
    expect(periodParams('2026')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  it('sin periodo no agrega filtros de fechas', () => {
    expect(periodParams('')).toEqual({});
  });
});
