import { useEffect, useMemo, useState } from 'react';
import type { Employee, Notice, NoticePreview, PreviewNoticeInput, Reason } from '@vacations/sdk';
import { sdk } from '../../../services/sdk';
import { getErrorMessage } from '../../../utils/get-error-message';
import { useFormSubmit } from '../../../hooks/use-form-submit';
import { useToast } from '../../../hooks/use-toast';
import { useAuth } from '../../../contexts/auth-context';
import { todayIso } from '../../../utils/format';
import { nextWeekday } from '../../../utils/calendar';
import { fitsWithin, firstFreeHour, overlapsAny, type TimeRange } from '../../../utils/time';
import { FormDrawer } from '../../../components/organisms/FormDrawer';
import { ConfirmDialog } from '../../../components/organisms/Dialog';
import { Input, Textarea } from '../../../components/atoms/Input';
import { SearchSelect } from '../../../components/molecules/SearchSelect';
import { CheckboxRow } from '../../../components/molecules/CheckboxRow';
import { DatePicker } from '../../../components/molecules/DatePicker';
import { DateRangePicker, type DateRange } from '../../../components/molecules/DateRangePicker';
import { HourRangePicker } from '../../../components/molecules/HourRangePicker';
import { FormField, SelectField } from '../../../components/molecules/FormField';
import { BreakdownBox } from './BreakdownBox';
import { FieldHint } from '../../../components/atoms/FieldText';

interface FixedEmployee {
  employee_id: number;
  employee_name: string;
}

interface AbsenceFormProps {
  title: string;
  submitLabel: string;
  reasons: Reason[];
  employee?: FixedEmployee;
  employees?: Employee[];
  notice?: Notice;
  onClose: () => void;
  onSaved: () => void;
}

interface FormState {
  employee_id: string;
  reason_id: string;
  range: DateRange;
  partial: boolean;
  hours: TimeRange | null;
  remarks: string;
}

const SATURDAY = 6;
const SUNDAY = 7;
const NO_BUSY: TimeRange[] = [];

const shortTime = (time: string) => time.slice(0, 5);

const initialState = (notice: Notice): FormState => ({
  employee_id: String(notice.employee_id),
  reason_id: String(notice.reason_id),
  range: {
    start: notice.absence_start_date,
    end: notice.absence_end_date,
    includeSaturday: notice.include_saturday,
    includeSunday: notice.include_sunday,
  },
  partial: notice.absence_start_time !== null,
  hours: notice.absence_start_time && notice.absence_end_time ? { start: shortTime(notice.absence_start_time), end: shortTime(notice.absence_end_time) } : null,
  remarks: notice.remarks ?? '',
});

const toPreviewInput = (
  form: FormState,
  hours: TimeRange | null,
  workingWeekdays: number[] = [],
  ignoreNoticeId?: number,
): PreviewNoticeInput | null => {
  if (!form.employee_id || !form.reason_id) return null;
  const { start, end, includeSaturday, includeSunday } = form.range;
  return {
    employee_id: Number(form.employee_id),
    reason_id: Number(form.reason_id),
    absence_start_date: start,
    absence_end_date: end,
    include_saturday: form.partial ? workingWeekdays.includes(SATURDAY) : includeSaturday,
    include_sunday: form.partial ? workingWeekdays.includes(SUNDAY) : includeSunday,
    absence_start_time: hours?.start ?? null,
    absence_end_time: hours?.end ?? null,
    ignore_notice_id: ignoreNoticeId,
  };
};

export function AbsenceForm({ title, submitLabel, reasons, employee, employees = [], notice, onClose, onSaved }: AbsenceFormProps) {
  const vacation = reasons.find((reason) => reason.affects_vacation_balance);
  const fixedEmployee =
    notice && employees.length === 0 ? { employee_id: notice.employee_id, employee_name: notice.employee_name ?? '' } : employee;
  const [form, setForm] = useState<FormState>(() =>
    notice
      ? initialState(notice)
      : {
          employee_id: employee ? String(employee.employee_id) : '',
          reason_id: String(vacation?.reason_id ?? reasons[0]?.reason_id ?? ''),
          range: { start: nextWeekday(todayIso()), end: nextWeekday(todayIso()), includeSaturday: false, includeSunday: false },
          partial: false,
          hours: null,
          remarks: '',
        },
  );  const [preview, setPreview] = useState<NoticePreview | null>(null);
  const [confirmingAdvance, setConfirmingAdvance] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(0);
  const { submitting, error, setError, submit } = useFormSubmit();
  const { can } = useAuth();
  const showToast = useToast();

  const employeeOptions = useMemo(
    () =>
      employees.map((option) => ({
        value: String(option.employee_id),
        label: `${option.employee_number} · ${option.employee_name}`,
      })),
    [employees],
  );

  const workHours = preview?.work_hours ?? null;
  const busy = preview?.busy_hours ?? NO_BUSY;
  const keepsChosen = form.hours && workHours && fitsWithin(form.hours, workHours) && !overlapsAny(form.hours, busy);
  const hours = form.partial && workHours ? (keepsChosen ? form.hours : firstFreeHour(workHours, busy)) : null;

  const input = toPreviewInput(form, hours, preview?.working_weekdays, notice?.notice_id);
  const inputKey = JSON.stringify(input);

  useEffect(() => {
    const previewInput: PreviewNoticeInput | null = JSON.parse(inputKey);
    if (!previewInput) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      sdk.notices
        .preview(previewInput, { signal: controller.signal })
        .then(setPreview)
        .catch((err: unknown) => {
          if (!controller.signal.aborted) setError(getErrorMessage(err));
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [inputKey, previewVersion, setError]);

  const setValue = <Field extends keyof FormState>(field: Field, value: FormState[Field]) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = () => {
    if (!input) {
      setError('Selecciona un trabajador válido de la lista.');
      return;
    }
    if (preview?.error) {
      setError(preview.error.message);
      return;
    }

    submit(async () => {
      const { ignore_notice_id: _ignored, ...changes } = input;
      const remarks = form.remarks.trim() || null;
      if (notice) await sdk.notices.update(notice.notice_id, { ...changes, remarks });
      else await sdk.notices.create({ ...input, remarks });
      onSaved();
    });
  };

  const workerName =
    employeeOptions.find((option) => option.value === form.employee_id)?.label.split(' · ')[1] ?? fixedEmployee?.employee_name;

  const advanceDays = async () => {
    setConfirmingAdvance(false);
    if (!preview?.balance) return;
    try {
      const { advanced_days: days } = await sdk.vacationEntitlements.advance(preview.balance.entitlement_id);
      showToast(`Se adelantaron ${days} días del siguiente periodo.`);
      setPreviewVersion((version) => version + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const changePartial = (partial: boolean) =>
    setForm((prev) => ({ ...prev, partial, range: partial ? { ...prev.range, end: prev.range.start } : prev.range }));

  const partialHint = !form.partial
    ? null
    : !form.employee_id
      ? 'Elige un trabajador para ver su horario.'
      : preview && !workHours
        ? 'Ese día no es laborable para el turno del trabajador.'
        : preview && !hours
          ? 'Ese día ya no tiene horas libres: las del turno están cubiertas por otros avisos.'
          : null;

  return (
    <FormDrawer
      title={title}
      submitLabel={submitLabel}
      submitting={submitting}
      submitDisabled={!input || Boolean(preview?.error) || (form.partial && !hours)}
      error={error}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <FormField label="Trabajador" htmlFor="af-employee">
        {fixedEmployee ? (
          <Input id="af-employee" value={fixedEmployee.employee_name} disabled />
        ) : (
          <SearchSelect
            id="af-employee"
            options={employeeOptions}
            value={form.employee_id}
            onChange={(value) => setValue('employee_id', value)}
            placeholder="Buscar trabajador por número o nombre..."
            fullWidth
          />
        )}
      </FormField>
      <SelectField
        id="af-reason"
        label="Motivo"
        value={form.reason_id}
        onChange={(value) => setValue('reason_id', value)}
        options={reasons.map((reason) => ({ value: reason.reason_id, label: reason.description }))}
        required
      />
      <CheckboxRow className="mb-3" checked={form.partial} onCheckedChange={(checked) => changePartial(checked === true)}>
        Solo unas horas del día
      </CheckboxRow>
      {form.partial ? (
        <FormField label="Día de la ausencia" htmlFor="af-date">
          <DatePicker
            id="af-date"
            value={form.range.start}
            onChange={(date) => setValue('range', { ...form.range, start: date, end: date })}
            workingWeekdays={preview?.working_weekdays}
          />
        </FormField>
      ) : (
        <FormField label="Fechas de la ausencia" htmlFor="af-dates" hint="Para un solo día, toca el mismo día dos veces.">
          <DateRangePicker
            id="af-dates"
            value={form.range}
            onChange={(range) => setValue('range', range)}
            workingWeekdays={preview?.working_weekdays}
          />
        </FormField>
      )}
      {partialHint && <FieldHint className="mb-3">{partialHint}</FieldHint>}
      {hours && workHours && (
        <FormField
          label="Horario de la ausencia"
          htmlFor="af-hours"
          hint={`Horario del turno ese día: ${workHours.start} a ${workHours.end}.`}
        >
          <HourRangePicker id="af-hours" value={hours} workHours={workHours} busy={busy} onChange={(range) => setValue('hours', range)} />
        </FormField>
      )}
      <BreakdownBox
        preview={input ? preview : null}
        verb={fixedEmployee && !notice ? 'Vas a tomar' : 'Va a tomar'}
        placeholder="Selecciona trabajador, motivo y fechas para ver el cálculo."
        onAdvance={can('balances:advance') ? () => setConfirmingAdvance(true) : undefined}
      />
      <FormField label="Observaciones" htmlFor="af-remarks">
        <Textarea
          id="af-remarks"
          rows={3}
          placeholder="Opcional"
          value={form.remarks}
          onChange={(e) => setValue('remarks', e.target.value)}
        />
      </FormField>
      {confirmingAdvance && (
        <ConfirmDialog
          title="Adelantar días del siguiente periodo"
          message={
            <>
              Se abrirán por adelantado los días del siguiente periodo de <strong>{workerName}</strong>. Al llegar su aniversario,
              ese periodo empezará con los días adelantados que ya haya usado descontados. ¿Confirmas?
            </>
          }
          confirmLabel="Adelantar días"
          onConfirm={advanceDays}
          onCancel={() => setConfirmingAdvance(false)}
        />
      )}
    </FormDrawer>
  );
}
