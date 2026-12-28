import type { DaysAndHours } from '@vacations/sdk';
import { Badge } from '../../../components/atoms/Badge';
import type { PeriodShare } from '../../../utils/balance';

interface BalanceBadgesProps {
  shares: PeriodShare[];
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

function Share({ share, boxed }: { share: PeriodShare; boxed: boolean }) {
  return (
    <div className={boxed ? 'flex flex-col gap-1.5 rounded-md border border-line p-2.5' : 'flex flex-col gap-1.5'}>
      {boxed && (
        <div className="flex items-center gap-2">
          <span className="w-24 text-xs text-muted">Periodo</span>
          <Badge tone="neutral">Período {share.year}</Badge>
        </div>
      )}
      <Row label="Otorgados" value={{ days: share.granted, hours: 0 }} tone="neutral" />
      <Row label="Usados" value={share.used} tone="warning" />
      <Row label="Disponibles" value={share.available} tone="success" />
    </div>
  );
}

export function BalanceBadges({ shares, remaining }: BalanceBadgesProps) {
  return (
    <div className="flex flex-col gap-2" aria-label="Días de vacaciones">
      {[...shares].reverse().map((share) => (
        <Share key={share.start} share={share} boxed={shares.length > 1} />
      ))}
      {remaining && <Row label="Quedarían" value={remaining} tone="neutral" />}
    </div>
  );
}
