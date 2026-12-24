import type { DaysAndHours } from '@vacations/sdk';
import { Badge } from '../../../components/atoms/Badge';
import { nextPeriod } from '../../../utils/calendar';

interface BalanceBadgesProps {
  total: number;
  advanced?: number;
  periodEnd?: string;
  used: DaysAndHours;
  available: DaysAndHours;
  remaining?: DaysAndHours | null;
}

const days = (count: number) => `${count} día${count === 1 ? '' : 's'}`;
const hours = (count: number) => `${count} h`;

function Row({ label, value, tone }: { label: string; value: DaysAndHours; tone: 'neutral' | 'warning' | 'success' }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 text-xs text-muted">{label}</span>
      <Badge tone={tone}>{days(value.days)}</Badge>
      <Badge tone={tone}>{hours(value.hours)}</Badge>
    </div>
  );
}

export function BalanceBadges({ total, advanced = 0, periodEnd, used, available, remaining }: BalanceBadgesProps) {
  const advancedPeriod = advanced > 0 && periodEnd ? nextPeriod(periodEnd) : null;

  return (
    <div className="flex flex-col gap-1.5" aria-label="Días de vacaciones">
      <Row label="Otorgados" value={{ days: total - advanced, hours: 0 }} tone="neutral" />
      <Row label="Usados" value={used} tone="warning" />
      <Row label="Disponibles" value={available} tone="success" />
      {remaining && <Row label="Quedarían" value={remaining} tone="neutral" />}
      {advancedPeriod && (
        <div className="flex items-center gap-2">
          <span className="w-24 text-xs text-muted">Tomando de</span>
          <Badge tone="neutral">Período {advancedPeriod.start.slice(0, 4)}</Badge>
        </div>
      )}
    </div>
  );
}
