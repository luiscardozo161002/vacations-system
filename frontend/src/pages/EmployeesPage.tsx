import { useEffect, useMemo, useState } from 'react';
import type { Employee, RecordStatus } from '@vacations/sdk';
import { sdk } from '../services/sdk';
import { config } from '../config';
import { getErrorMessage } from '../utils/get-error-message';
import { refreshData } from '../services/query-client';
import { usePageFilters } from '../hooks/use-page-filters';
import { usePagedList } from '../hooks/use-paged-list';
import { useRecordForm } from '../hooks/use-record-form';
import { formatCode, formatDate, todayIso } from '../utils/format';
import { departmentColor } from '../features/organization/colors';
import { ColorBadge } from '../components/atoms/ColorBadge';
import { PersonCell } from '../components/molecules/PersonCell';
import { saveFile } from '../utils/save-file';
import { Icon } from '../components/atoms/Icon';
import { DataTable, type Column } from '../components/organisms/DataTable';
import { ConfirmDialog } from '../components/organisms/Dialog';
import { PageHeader } from '../components/molecules/PageHeader';
import { ClearFilters } from '../components/molecules/ClearFilters';
import { Select } from '../components/atoms/Select';
import { StatusBadge } from '../components/atoms/StatusBadge';
import { useIsGlobal } from '../hooks/use-is-global';
import { statusAction } from '../utils/status-action';
import { OrgFilters } from '../features/organization/components/OrgFilters';
import { ORG_FILTERS, orgParams } from '../features/organization/org-filters';
import { SearchInput } from '../components/molecules/SearchInput';
import { useToast } from '../hooks/use-toast';
import { useDepartments } from '../features/departments/hooks/useDepartments';
import { useShifts } from '../features/shifts/hooks/useShifts';
import { EmployeeForm } from '../features/employees/components/EmployeeForm';
import { EmployeeProfile } from '../features/employees/components/EmployeeProfile';
import { AccessDialog, type GrantedAccess } from '../features/employees/components/AccessDialog';
import { useAuth } from '../contexts/auth-context';
import { IconButton } from '../components/atoms/IconButton';
import { Button } from '../components/atoms/Button';
import { RowActions, Toolbar } from '../components/molecules/Toolbar';

const FILTERS = { q: '', ...ORG_FILTERS, estado: '', perfil: '' };

const STATUS_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  { value: 'active', label: 'Activo' },
  { value: 'inactive', label: 'Inactivo' },
];

export function EmployeesPage() {
  const showToast = useToast();
  const { can } = useAuth();
  const isGlobal = useIsGlobal();
  const { filters, page, setFilter, setPage, clear, active } = usePageFilters(FILTERS);
  const form = useRecordForm<Employee>();

  const { departments, error: departmentsError } = useDepartments();
  const { shifts, error: shiftsError } = useShifts();

  const employeesParams = useMemo(
    () => ({
      page,
      pageSize: config.pageSize,
      search: filters.q || undefined,
      ...orgParams(filters),
      status: filters.estado ? (filters.estado as RecordStatus) : undefined,
    }),
    [page, filters],
  );

  const { data, loading, error: listError } = usePagedList('employees', sdk.employees, employeesParams);

  const [statusTarget, setStatusTarget] = useState<Employee | null>(null);
  const action = statusAction(isGlobal, statusTarget?.status !== 'inactive');
  const [createdAccess, setCreatedAccess] = useState<GrantedAccess | null>(null);
  const [exporting, setExporting] = useState(false);
  const [profileEmployee, setProfileEmployee] = useState<Employee | null>(null);

  useEffect(() => {
    if (!filters.perfil) return;
    setFilter({ perfil: '' });
    sdk.employees
      .get(Number(filters.perfil))
      .then(setProfileEmployee)
      .catch((err: unknown) => showToast(getErrorMessage(err)));
  }, [filters.perfil, setFilter, showToast]);

  const loadError = listError ?? departmentsError ?? shiftsError;

  const departmentsById = useMemo(
    () => new Map(departments.map((department) => [department.department_id, department])),
    [departments],
  );

  const shiftNames = useMemo(() => new Map(shifts.map((shift) => [shift.shift_id, shift.shift_name])), [shifts]);
  const shiftNameOf = (employee: Employee) => (employee.shift_id ? shiftNames.get(employee.shift_id) : undefined) ?? 'Sin turno';

  const handleSaved = (message: string, access?: GrantedAccess) => {
    form.saved(message);
    if (access) setCreatedAccess(access);
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    setStatusTarget(null);
    try {
      if (statusTarget.status === 'inactive') await sdk.employees.update(statusTarget.employee_id, { status: 'active' });
      else await sdk.employees.remove(statusTarget.employee_id);
      showToast(`${action.done} a ${statusTarget.employee_name}.`);
      refreshData();
    } catch (err) {
      showToast(getErrorMessage(err));
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { page: _page, pageSize: _pageSize, ...exportFilters } = employeesParams;
      saveFile(await sdk.employees.exportCsv(exportFilters), `trabajadores-${todayIso()}.csv`);
    } catch (err) {
      showToast(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const columns: Column<Employee>[] = [
    {
      header: 'Nombre',
      render: (employee) => <PersonCell name={employee.employee_name} />,
    },
    { header: 'Número', render: (employee) => employee.employee_number },
    {
      header: 'Departamento',
      render: (employee) => {
        const department = departmentsById.get(employee.department_id);
        return (
          <span className="flex flex-wrap items-center gap-1.5">
            {department?.department_name}
            {department?.branch_code && (
              <ColorBadge color={departmentColor(department)}>{formatCode(department.branch_code)}</ColorBadge>
            )}
          </span>
        );
      },
    },
    { header: 'Turno', render: (employee) => shiftNameOf(employee) },
    { header: 'Ingreso', render: (employee) => formatDate(employee.start_date) },
    ...(isGlobal ? [{ header: 'Estado', render: (employee: Employee) => <StatusBadge status={employee.status} /> }] : []),
    {
      header: '',
      render: (employee) => (
        <RowActions>
          <IconButton title="Ver perfil" onClick={() => setProfileEmployee(employee)}>
            <Icon name="eye" />
          </IconButton>
          {can('employees:update') && (
            <IconButton title="Editar" onClick={() => form.open(employee)}>
              <Icon name="edit" />
            </IconButton>
          )}
          {can('employees:delete') && (
            <IconButton title={statusAction(isGlobal, employee.status === 'active').label} onClick={() => setStatusTarget(employee)}>
              <Icon name={statusAction(isGlobal, employee.status === 'active').icon} />
            </IconButton>
          )}
        </RowActions>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Trabajadores" subtitle="Catálogo de personal, departamentos y turnos.">
        {can('employees:create') && (
          <Button onClick={() => form.open()} disabled={departments.length === 0}>
            <Icon name="plus" /> Nuevo trabajador
          </Button>
        )}
      </PageHeader>

      <Toolbar>
        <SearchInput
          id="emp-search"
          placeholder="Buscar por nombre o número..."
          value={filters.q}
          onSearch={(q) => setFilter({ q })}
        />
        <OrgFilters idPrefix="emp" filters={filters} setFilter={setFilter} />
        {isGlobal && (
          <Select compact aria-label="Estado" value={filters.estado} onChange={(estado) => setFilter({ estado })} options={STATUS_OPTIONS} />
        )}
        <ClearFilters active={active} onClear={clear} />
        <IconButton title="Exportar" onClick={exportCsv} disabled={exporting}>
          <Icon name="download" />
        </IconButton>
      </Toolbar>

      <DataTable
        columns={columns}
        data={data}
        rowKey={(employee) => employee.employee_id}
        page={page}
        onPageChange={setPage}
        loading={loading}
        emptyMessage={loadError ?? 'No hay trabajadores con estos filtros.'}
      />

      {form.isOpen && (
        <EmployeeForm
          key={form.record?.employee_id ?? 'new'}
          employee={form.record}
          departments={departments}
          shifts={shifts}
          onClose={form.close}
          onSaved={handleSaved}
        />
      )}

      {createdAccess && <AccessDialog access={createdAccess} onClose={() => setCreatedAccess(null)} />}

      {profileEmployee && (
        <EmployeeProfile
          employee={profileEmployee}
          departmentName={departmentsById.get(profileEmployee.department_id)?.department_name ?? ''}
          shiftName={shiftNameOf(profileEmployee)}
          onClose={() => setProfileEmployee(null)}
        />
      )}

      {statusTarget && (
        <ConfirmDialog
          title={`${action.label} trabajador`}
          message={
            <>
              ¿Confirmas {action.label.toLowerCase()} a <strong>{statusTarget.employee_name}</strong>?
              {isGlobal ? '' : ' Dejará de aparecer en el sistema y su cuenta de acceso se cerrará.'}
            </>
          }
          confirmLabel={action.label}
          onConfirm={confirmStatusChange}
          onCancel={() => setStatusTarget(null)}
        />
      )}
    </>
  );
}
