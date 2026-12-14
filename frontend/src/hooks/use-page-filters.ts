import { useCallback, useMemo } from 'react';
import { useUrlFilters } from './use-url-filters';

const SEARCH_KEY = 'q';

export function usePageFilters<T extends Record<string, string>>(defaults: T) {
  type Filters = T & { pagina: string };

  const withPage = useMemo(() => ({ ...defaults, pagina: '1' }) as Filters, [defaults]);
  const [filters, update] = useUrlFilters(withPage);

  const selectors = useMemo(() => (Object.keys(defaults) as (keyof T)[]).filter((key) => key !== SEARCH_KEY), [defaults]);

  const setFilter = useCallback((changes: Partial<T>) => update({ ...changes, pagina: '1' } as Partial<Filters>), [update]);
  const setPage = useCallback((page: number) => update({ pagina: String(page) } as Partial<Filters>), [update]);
  const clear = useCallback(
    () => update({ ...Object.fromEntries(selectors.map((key) => [key, defaults[key]])), pagina: '1' } as Partial<Filters>),
    [update, selectors, defaults],
  );
  const active = selectors.some((key) => filters[key] !== defaults[key]);

  return { filters, page: Number(filters.pagina), setFilter, setPage, clear, active };
}
