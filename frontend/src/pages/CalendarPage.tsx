import { useMemo } from 'react';
import type { Calendar, CalendarAbsence, Holiday } from '@vacations/sdk';
import { sdk } from '../services/sdk';
import { useApiQuery } from '../hooks/use-api-query';
import { useUrlFilters } from '../hooks/use-url-filters';
import { todayIso } from '../utils/format';
import { Icon } from '../components/atoms/Icon';
import { PageHeader } from '../components/molecules/PageHeader';
import { Button } from '../components/atoms/Button';
import { IconButton } from '../components/atoms/IconButton';
import { Card, CardHeader, CardTitle } from '../components/molecules/Card';
import { FieldError } from '../components/atoms/FieldText';
import { cn } from '../utils/cn';
import { useAuth } from '../contexts/auth-context';
import { Toolbar } from '../components/molecules/Toolbar';
import { ClearFilters } from '../components/molecules/ClearFilters';
import { OrgFilters } from '../features/organization/components/OrgFilters';
import { ORG_FILTERS, orgParams } from '../features/organization/org-filters';
import { DayPill } from '../features/calendar/components/DayPill';
import { MONTH_NAMES, WEEKDAYS, monthCells, monthOf, reasonHue, toIso } from '../utils/calendar';

const FILTERS = { mes: '', ...ORG_FILTERS };

const SATURDAY = 5;
const SUNDAY = 6;

const weekendHeader = (index: number) => cn(index === SATURDAY && 'text-warning-fg', index === SUNDAY && 'text-danger-fg');
const weekendCell = (index: number) => cn(index === SATURDAY && 'bg-warning', index === SUNDAY && 'bg-danger');

const currentMonth = () => monthOf(toIso(new Date()));

const groupByDate = (calendar: Calendar | undefined) => {
  const absences = new Map<string, CalendarAbsence[]>();
  const holidays = new Map<string, Holiday>();
  if (!calendar) return { absences, holidays };

  calendar.holidays.forEach((holiday) => holidays.set(holiday.date, holiday));
  calendar.absences.forEach((absence) =>
    absence.dates.forEach((date) => absences.set(date, [...(absences.get(date) ?? []), absence])),
  );
  return { absences, holidays };
};

const reasonsOf = (calendar: Calendar | undefined) => {
  const reasons = new Map<number, string>();
  calendar?.absences.forEach((absence) => reasons.set(absence.reason_id, absence.reason_description));
  return [...reasons].sort(([a], [b]) => a - b);
};

export function CalendarPage() {
  const { can } = useAuth();
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const org = orgParams(filters);
  const orgActive = Object.values(org).some(Boolean);
  const [year, monthNumber] = (filters.mes || currentMonth()).split('-').map(Number);
  const view = useMemo(() => ({ year, month: monthNumber - 1 }), [year, monthNumber]);

  const cells = useMemo(() => monthCells(view.year, view.month), [view]);
  const today = todayIso();

  const from = toIso(new Date(view.year, view.month, 1));
  const to = toIso(new Date(view.year, view.month + 1, 0));
  const { data: calendar, error } = useApiQuery(['calendar', from, to, filters.empresa, filters.sede, filters.departamento], (signal) =>
    sdk.calendar.get({ from, to, ...org }, { signal }),
  );

  const { absences, holidays } = useMemo(() => groupByDate(calendar), [calendar]);
  const reasons = useMemo(() => reasonsOf(calendar), [calendar]);

  const moveMonth = (delta: number) => {
    const month = toIso(new Date(view.year, view.month + delta, 1)).slice(0, 7);
    setFilters({ mes: month === currentMonth() ? '' : month });
  };

  const goToday = () => setFilters({ mes: '' });

  return (
    <>
      <PageHeader title="Calendario de vacaciones" subtitle="Vista mensual de ausencias aprobadas y pendientes." />
      {can('departments:view') && (
        <Toolbar>
          <OrgFilters idPrefix="cal" filters={filters} setFilter={setFilters} />
          <ClearFilters active={orgActive} onClear={() => setFilters(ORG_FILTERS)} />
        </Toolbar>
      )}
      {error && <FieldError>{error}</FieldError>}
      <Card>
        <CardHeader>
          <CardTitle>
            {MONTH_NAMES[view.month]} {view.year}
          </CardTitle>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={goToday}>
              Hoy
            </Button>
            <IconButton title="Mes anterior" onClick={() => moveMonth(-1)}>
              <Icon name="chevron-left" />
            </IconButton>
            <IconButton title="Mes siguiente" onClick={() => moveMonth(1)}>
              <Icon name="chevron-right" />
            </IconButton>
          </div>
        </CardHeader>
        {reasons.length > 0 && (
          <div className="mb-3.5 flex flex-wrap items-center gap-2" aria-label="Motivos de ausencia">
            {reasons.map(([reasonId, description]) => (
              <DayPill key={reasonId} hue={reasonHue(reasonId)} className="px-2 py-1 text-xs">
                {description}
              </DayPill>
            ))}
          </div>
        )}
        <div className="overflow-x-auto">
          <div className="grid grid-cols-[repeat(7,minmax(120px,1fr))] border-t border-l border-line bg-surface">
            {WEEKDAYS.map((weekday, index) => (
              <div
                key={weekday}
                className={cn(
                  'border-r border-b border-line bg-subtle px-2.5 py-2 text-[11.5px] font-semibold text-muted uppercase',
                  weekendHeader(index),
                )}
              >
                {weekday}
              </div>
            ))}
            {cells.map((cell, index) => {
              const holiday = cell.inMonth ? holidays.get(cell.date) : undefined;
              const entries = cell.inMonth ? (absences.get(cell.date) ?? []) : [];
              const isToday = cell.date === today;
              return (
                <div
                  key={cell.date}
                  className={cn(
                    'flex min-h-24 flex-col gap-1 border-r border-b border-line bg-surface p-2 text-[12.5px] text-muted',
                    cell.inMonth && weekendCell(index % 7),
                    !cell.inMonth && 'bg-subtle text-faint',
                    isToday && 'shadow-[inset_0_0_0_2px_var(--text)]',
                  )}
                >
                  <span className={cn('text-sm font-semibold text-fg', !cell.inMonth && 'text-faint')}>
                    {cell.day}
                  </span>
                  {holiday && (
                    <DayPill title={`${holiday.name} — descanso obligatorio`}>{holiday.name}</DayPill>
                  )}
                  {entries.map((absence) => (
                    <DayPill
                      key={absence.notice_id}
                      hue={reasonHue(absence.reason_id)}
                      pending={absence.status === 'pending'}
                      title={`${absence.employee_name} — ${absence.reason_description}${absence.status === 'pending' ? ' (pendiente de aprobación)' : ''}`}
                    >
                      {absence.employee_name.split(' ')[0]}
                    </DayPill>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </>
  );
}
