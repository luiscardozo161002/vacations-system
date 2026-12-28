import { useMemo } from 'react';
import type { VacationEntitlement } from '@vacations/sdk';
import { sdk } from '../services/sdk';
import { config } from '../config';
import { usePageFilters } from '../hooks/use-page-filters';
import { usePagedList } from '../hooks/use-paged-list';
import { formatDate, formatDays, formatDaysHours } from '../utils/format';
import { entitlementShares, type PeriodShare } from '../utils/balance';
import { DataTable, type Column } from '../components/organisms/DataTable';
import { Icon } from '../components/atoms/Icon';
import { PageHeader } from '../components/molecules/PageHeader';
import { ClearFilters } from '../components/molecules/ClearFilters';
import { PersonCell } from '../components/molecules/PersonCell';
import { SearchInput } from '../components/molecules/SearchInput';
import { RowActions, Toolbar } from '../components/molecules/Toolbar';
import { IconButton } from '../components/atoms/IconButton';
import { useRecordForm } from '../hooks/use-record-form';
import { BalanceForm } from '../features/balances/components/BalanceForm';
import { OrgFilters } from '../features/organization/components/OrgFilters';
import { ORG_FILTERS, orgParams } from '../features/organization/org-filters';
import { useAuth } from '../contexts/auth-context';
import { EmployeeDashboard } from '../features/dashboard/components/EmployeeDashboard';

const FILTERS = { q: '', ...ORG_FILTERS };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

interface BalanceRow {
  balance: VacationEntitlement;
  share: PeriodShare;
}

const toRows = (balances: VacationEntitlement[]): BalanceRow[] =>
  balances.flatMap((balance) => entitlementShares(balance).map((share) => ({ balance, share })));

const buildColumns = (onAdjust?: (balance: VacationEntitlement) => void): Column<BalanceRow>[] => [
  { header: 'Trabajador', render: ({ balance }) => <PersonCell name={balance.employee_name} /> },
  { header: 'Departamento', render: ({ balance }) => balance.department_name },
  { header: 'Antigüedad', render: ({ balance, share }) => plural(balance.years_of_service + (share.advanced ? 1 : 0), 'año') },
  { header: 'Otorgados', render: ({ share }) => formatDays(share.granted) },
  { header: 'Usados', render: ({ share }) => formatDaysHours(share.used.days, share.used.hours) },
  {
    header: 'Disponibles',
    render: ({ balance, share }) => (
      <>
        {formatDaysHours(share.available.days, share.available.hours)}{' '}
        <span className="text-[12.5px] text-muted">(turno de {balance.daily_hours}h)</span>
      </>
    ),
  },
  {
    header: 'Periodo',
    render: ({ share }) => `${formatDate(share.start)} – ${formatDate(share.end)}`,
  },
  ...(onAdjust
    ? [
        {
          header: '',
          render: ({ balance, share }: BalanceRow) =>
            share.advanced ? null : (
              <RowActions>
                <IconButton title="Ajustar días" onClick={() => onAdjust(balance)}>
                  <Icon name="edit" />
                </IconButton>
              </RowActions>
            ),
        },
      ]
    : []),
];

function BalancesTable({ canAdjust }: { canAdjust: boolean }) {
  const form = useRecordForm<VacationEntitlement>();
  const { filters, page, setFilter, setPage, clear, active } = usePageFilters(FILTERS);
  const params = useMemo(
    () => ({ status: 'active' as const, page, pageSize: config.pageSize, search: filters.q || undefined, ...orgParams(filters) }),
    [page, filters],
  );
  const { data, loading, error } = usePagedList('balances', sdk.vacationEntitlements, params);
  const rows = useMemo(() => (data ? { ...data, data: toRows(data.data) } : data), [data]);

  return (
    <>
      <PageHeader
        title="Días de vacaciones"
        subtitle="Días de vacaciones por trabajador: días y horas otorgados, usados y disponibles, por periodo."
      />

      <Toolbar>
        <SearchInput id="bal-search" placeholder="Buscar por nombre o número..." value={filters.q} onSearch={(q) => setFilter({ q })} />
        <OrgFilters idPrefix="bal" filters={filters} setFilter={setFilter} />
        <ClearFilters active={active} onClear={clear} />
      </Toolbar>

      <DataTable
        columns={buildColumns(canAdjust ? form.open : undefined)}
        data={rows}
        rowKey={({ balance, share }) => `${balance.entitlement_id}-${share.start}`}
        page={page}
        onPageChange={setPage}
        loading={loading}
        emptyMessage={error ?? 'No hay días de vacaciones generados. Los periodos abren cuando cada trabajador cumple un año de servicio.'}
      />
      {form.record && <BalanceForm balance={form.record} onClose={form.close} onSaved={form.saved} />}
    </>
  );
}

export function BalancesPage() {
  const { can } = useAuth();
  if (!can('employees:view')) return <EmployeeDashboard />;
  return <BalancesTable canAdjust={can('balances:update')} />;
}
