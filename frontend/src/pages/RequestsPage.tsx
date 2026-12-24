import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Notice, NoticeStatus } from '@vacations/sdk';
import { sdk } from '../services/sdk';
import { config } from '../config';
import { refreshData } from '../services/query-client';
import { usePageFilters } from '../hooks/use-page-filters';
import { usePagedList } from '../hooks/use-paged-list';
import { useRecordForm } from '../hooks/use-record-form';
import { useToast } from '../hooks/use-toast';
import { formatAbsenceRange, formatDaysHours } from '../utils/format';
import { Icon } from '../components/atoms/Icon';
import { DataTable, type Column } from '../components/organisms/DataTable';
import { Select } from '../components/atoms/Select';
import { PageHeader } from '../components/molecules/PageHeader';
import { ClearFilters } from '../components/molecules/ClearFilters';
import { PersonCell } from '../components/molecules/PersonCell';
import { SearchInput } from '../components/molecules/SearchInput';
import { OrgFilters } from '../features/organization/components/OrgFilters';
import { ORG_FILTERS, orgParams } from '../features/organization/org-filters';
import { StatusBadge } from '../components/atoms/StatusBadge';
import { useAuth } from '../contexts/auth-context';
import { useReasons } from '../features/reasons/hooks/useReasons';
import { AbsenceForm } from '../features/requests/components/AbsenceForm';
import { AbsenceDetail } from '../features/requests/components/AbsenceDetail';
import { IconButton } from '../components/atoms/IconButton';
import { Button } from '../components/atoms/Button';
import { RowActions, Toolbar } from '../components/molecules/Toolbar';
import { periodOptions, periodParams } from '../features/requests/period-filter';

const FILTERS = { q: '', estado: '', motivo: '', periodo: '', ...ORG_FILTERS };

const STATUS_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  { value: 'pending', label: 'Pendiente' },
  { value: 'approved', label: 'Aprobada' },
  { value: 'rejected', label: 'Rechazada' },
  { value: 'cancelled', label: 'Cancelada' },
];

export function RequestsPage() {
  const { user, can } = useAuth();
  const showToast = useToast();
  const isEmployee = !can('departments:view');
  const canCreate = can('requests:create') && Boolean(user?.employee);

  const { filters, page, setFilter, setPage, clear, active } = usePageFilters(FILTERS);
  const location = useLocation();
  const navigate = useNavigate();
  const form = useRecordForm(canCreate && Boolean(location.state?.create));
  const [selected, setSelected] = useState<Notice | null>(null);
  const [editing, setEditing] = useState<Notice | null>(null);

  const { reasons } = useReasons();

  useEffect(() => {
    if (location.state?.create) navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location, navigate]);

  const params = useMemo(
    () => ({
      kind: 'request' as const,
      page,
      pageSize: config.pageSize,
      status: filters.estado ? (filters.estado as NoticeStatus) : undefined,
      reason_id: filters.motivo ? Number(filters.motivo) : undefined,
      search: filters.q || undefined,
      ...periodParams(filters.periodo),
      ...orgParams(filters),
      sort: '-request_date',
    }),
    [page, filters],
  );

  const { data, loading, error } = usePagedList('notices', sdk.notices, params);

  const reasonOptions = useMemo(
    () => [
      { value: '', label: 'Todos los motivos' },
      ...reasons.map((reason) => ({ value: String(reason.reason_id), label: reason.description })),
    ],
    [reasons],
  );

  const columns: Column<Notice>[] = [
    { header: 'Trabajador', render: (notice) => <PersonCell name={notice.employee_name} /> },
    { header: 'Departamento', render: (notice) => notice.department_name },
    { header: 'Fecha y horario', render: (notice) => formatAbsenceRange(notice) },
    { header: 'Días', render: (notice) => formatDaysHours(notice.days_taken, notice.hours_taken) },
    { header: 'Motivo', render: (notice) => notice.reason_description },
    { header: 'Estado', render: (notice) => <StatusBadge status={notice.status} /> },
    {
      header: '',
      render: (notice) => (
        <RowActions>
          <IconButton title="Ver detalle" onClick={() => setSelected(notice)}>
            <Icon name="eye" />
          </IconButton>
        </RowActions>
      ),
    },
  ];

  const handleChanged = () => {
    setSelected(null);
    refreshData();
  };

  return (
    <>
      <PageHeader
        title={isEmployee ? 'Mis solicitudes de avisos de ausencia' : 'Solicitudes de avisos de ausencia'}
        subtitle={
          isEmployee
            ? 'Tus solicitudes de vacaciones, con fecha y, si aplica, horario de inicio y fin.'
            : 'Solicitudes de vacaciones de los trabajadores, con fecha y, si aplica, horario de inicio y fin.'
        }
      >
        {canCreate && (
          <Button onClick={() => form.open()} disabled={reasons.length === 0}>
            <Icon name="plus" /> Nueva solicitud
          </Button>
        )}
      </PageHeader>

      <Toolbar>
        {!isEmployee && (
          <SearchInput id="req-search" placeholder="Buscar por nombre o número..." value={filters.q} onSearch={(q) => setFilter({ q })} />
        )}
        <Select compact aria-label="Estado" value={filters.estado} onChange={(estado) => setFilter({ estado })} options={STATUS_OPTIONS} />
        <Select compact aria-label="Motivo" value={filters.motivo} onChange={(motivo) => setFilter({ motivo })} options={reasonOptions} />
        <Select compact aria-label="Periodo" value={filters.periodo} onChange={(periodo) => setFilter({ periodo })} options={periodOptions()} />
        {!isEmployee && <OrgFilters idPrefix="req" filters={filters} setFilter={setFilter} />}
        <ClearFilters active={active} onClear={clear} />
      </Toolbar>

      <DataTable
        columns={columns}
        data={data}
        rowKey={(notice) => notice.notice_id}
        page={page}
        onPageChange={setPage}
        loading={loading}
        emptyMessage={error ?? 'No hay solicitudes con estos filtros.'}
      />

      {form.isOpen && user?.employee && reasons.length > 0 && (
        <AbsenceForm
          title="Nueva solicitud de aviso de ausencia"
          submitLabel="Enviar solicitud"
          reasons={reasons}
          employee={user.employee}
          onClose={form.close}
          onSaved={() => form.saved('Solicitud enviada, queda pendiente de aprobación.')}
        />
      )}

      {selected && user && (
        <AbsenceDetail
          key={selected.notice_id}
          notice={selected}
          user={user}
          can={can}
          onClose={() => setSelected(null)}
          onChanged={handleChanged}
          onEdit={(notice) => {
            setSelected(null);
            setEditing(notice);
          }}
        />
      )}

      {editing && reasons.length > 0 && (
        <AbsenceForm
          title="Editar solicitud de aviso de ausencia"
          submitLabel="Guardar cambios"
          reasons={reasons}
          notice={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            showToast('Solicitud actualizada.');
            refreshData();
          }}
        />
      )}
    </>
  );
}
