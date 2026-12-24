import { useMemo, useState } from 'react';
import type { Notice, NoticeStatus } from '@vacations/sdk';
import { sdk } from '../services/sdk';
import { config } from '../config';
import { refreshData } from '../services/query-client';
import { usePageFilters } from '../hooks/use-page-filters';
import { usePagedList } from '../hooks/use-paged-list';
import { useRecordForm } from '../hooks/use-record-form';
import { formatAbsenceRange, todayIso } from '../utils/format';
import { getErrorMessage } from '../utils/get-error-message';
import { saveFile } from '../utils/save-file';
import { useToast } from '../hooks/use-toast';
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
import { useActiveEmployees } from '../features/employees/hooks/useActiveEmployees';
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
  { value: 'approved', label: 'Aprobado' },
  { value: 'cancelled', label: 'Cancelado' },
];

export function NoticesPage() {
  const { user, can } = useAuth();
  const canRegister = can('notices:create');

  const { filters, page, setFilter, setPage, clear, active } = usePageFilters(FILTERS);
  const form = useRecordForm();
  const [selected, setSelected] = useState<Notice | null>(null);
  const [editing, setEditing] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const showToast = useToast();

  const { reasons } = useReasons();
  const { employees } = useActiveEmployees(canRegister);

  const params = useMemo(
    () => ({
      kind: 'notice' as const,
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
    { header: 'Motivo', render: (notice) => notice.reason_description },
    { header: 'Fecha', render: (notice) => formatAbsenceRange(notice) },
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

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { page: _page, pageSize: _pageSize, sort: _sort, ...exportFilters } = params;
      saveFile(await sdk.notices.exportCsv(exportFilters), `avisos-${todayIso()}.csv`);
    } catch (err) {
      showToast(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const handleChanged = () => {
    setSelected(null);
    refreshData();
  };

  return (
    <>
      <PageHeader
        title={canRegister ? 'Avisos' : 'Mis avisos'}
        subtitle={
          canRegister
            ? 'Avisos de ausencia que Recursos Humanos registra para los trabajadores de sus sedes.'
            : 'Tus avisos de ausencia registrados por Recursos Humanos.'
        }
      >
        {canRegister && (
          <Button onClick={() => form.open()} disabled={reasons.length === 0 || employees.length === 0}>
            <Icon name="plus" /> Nuevo aviso
          </Button>
        )}
      </PageHeader>

      <Toolbar>
        {canRegister && (
          <SearchInput id="not-search" placeholder="Buscar por nombre o número..." value={filters.q} onSearch={(q) => setFilter({ q })} />
        )}
        <Select compact aria-label="Estado" value={filters.estado} onChange={(estado) => setFilter({ estado })} options={STATUS_OPTIONS} />
        <Select compact aria-label="Motivo" value={filters.motivo} onChange={(motivo) => setFilter({ motivo })} options={reasonOptions} />
        <Select compact aria-label="Periodo" value={filters.periodo} onChange={(periodo) => setFilter({ periodo })} options={periodOptions()} />
        {canRegister && <OrgFilters idPrefix="not" filters={filters} setFilter={setFilter} />}
        <ClearFilters active={active} onClear={clear} />
        {canRegister && (
          <IconButton title="Exportar" onClick={exportCsv} disabled={exporting}>
            <Icon name="download" />
          </IconButton>
        )}
      </Toolbar>

      <DataTable
        columns={columns}
        data={data}
        rowKey={(notice) => notice.notice_id}
        page={page}
        onPageChange={setPage}
        loading={loading}
        emptyMessage={error ?? 'No hay avisos registrados.'}
      />

      {form.isOpen && (
        <AbsenceForm
          title="Nuevo aviso"
          submitLabel="Registrar aviso"
          reasons={reasons}
          employees={employees}
          onClose={form.close}
          onSaved={() => form.saved('Aviso registrado.')}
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
          title="Editar aviso"
          submitLabel="Guardar cambios"
          reasons={reasons}
          employees={employees}
          notice={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            showToast('Aviso actualizado.');
            refreshData();
          }}
        />
      )}
    </>
  );
}
