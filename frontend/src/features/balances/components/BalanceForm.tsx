import { useState } from 'react';
import type { VacationEntitlement } from '@vacations/sdk';
import { sdk } from '../../../services/sdk';
import { useFormSubmit } from '../../../hooks/use-form-submit';
import { formatDate, formatDays } from '../../../utils/format';
import { FormDrawer } from '../../../components/organisms/FormDrawer';
import { TextField } from '../../../components/molecules/FormField';
import { KeyValue, KeyValueGrid } from '../../../components/molecules/KeyValue';

interface BalanceFormProps {
  balance: VacationEntitlement;
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface Amount {
  days: string;
  hours: string;
}

const EPSILON = 0.001;

const round = (value: number) => Math.round(value * 100) / 100;

export function BalanceForm({ balance, onClose, onSaved }: BalanceFormProps) {
  const dailyHours = balance.daily_hours;
  const capacity = balance.total_days * dailyHours;
  const toHours = (amount: Amount) => (Number(amount.days) || 0) * dailyHours + (Number(amount.hours) || 0);
  const toAmount = (hours: number): Amount => {
    const clamped = Math.max(0, hours);
    const days = Math.floor((clamped + EPSILON) / dailyHours);
    return { days: String(days), hours: String(round(clamped - days * dailyHours)) };
  };

  const [used, setUsed] = useState<Amount>({ days: String(balance.used_days), hours: String(balance.used_hours) });
  const [available, setAvailable] = useState<Amount>({
    days: String(balance.available.days),
    hours: String(balance.available.hours),
  });
  const { submitting, error, setError, submit } = useFormSubmit();

  const editUsed = (change: Partial<Amount>) => {
    const next = { ...used, ...change };
    setUsed(next);
    setAvailable(toAmount(capacity - toHours(next)));
  };

  const editAvailable = (change: Partial<Amount>) => {
    const next = { ...available, ...change };
    setAvailable(next);
    setUsed(toAmount(capacity - toHours(next)));
  };

  const validate = () => {
    const withinCapacity = toHours(used) <= capacity + EPSILON && toHours(available) <= capacity + EPSILON;
    setError(withinCapacity ? null : `Los días usados no pueden pasar de los ${balance.total_days} días otorgados.`);
    return withinCapacity;
  };

  const handleSubmit = () => {
    const adjusted = toAmount(toHours(used));
    submit(async () => {
      await sdk.vacationEntitlements.update(balance.entitlement_id, {
        used_days: Number(adjusted.days),
        used_hours: Number(adjusted.hours),
      });
      onSaved(`Días de ${balance.employee_name} ajustados.`);
    });
  };

  return (
    <FormDrawer
      title="Ajustar días"
      submitLabel="Guardar ajuste"
      locked
      confirm={`¿Guardar el ajuste de días de ${balance.employee_name}? Queda registrado en la auditoría.`}
      submitting={submitting}
      error={error}
      validate={validate}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <KeyValueGrid className="mb-4">
        <KeyValue label="Trabajador">{balance.employee_name}</KeyValue>
        <KeyValue label="Periodo">{`${formatDate(balance.period_start)} – ${formatDate(balance.period_end)}`}</KeyValue>
        <KeyValue label="Otorgados">{formatDays(balance.total_days - balance.advanced_days)}</KeyValue>
        <KeyValue label="Turno">{`${dailyHours} h por día`}</KeyValue>
      </KeyValueGrid>
      <div className="grid grid-cols-2 gap-3">
        <TextField id="bal-used-days" label="Días usados" type="number" min={0} step={1} value={used.days} onChange={(days) => editUsed({ days })} />
        <TextField id="bal-used-hours" label="Horas usadas" type="number" min={0} step={0.25} value={used.hours} onChange={(hours) => editUsed({ hours })} />
        <TextField id="bal-avail-days" label="Días disponibles" type="number" min={0} step={1} value={available.days} onChange={(days) => editAvailable({ days })} />
        <TextField id="bal-avail-hours" label="Horas disponibles" type="number" min={0} step={0.25} value={available.hours} onChange={(hours) => editAvailable({ hours })} />
      </div>
    </FormDrawer>
  );
}
