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

function Share({ share, titled }: { share: PeriodShare; titled: boolean }) {
  return (
    <>
      {titled && (
        <div className="flex items-center gap-2">
          <span className="w-24 text-xs text-muted">Periodo</span>
          <Badge tone="neutral">Período {share.year}</Badge>
        </div>
      )}
      <Row label="Otorgados" value={{ days: share.granted, hours: 0 }} tone="neutral" />
      <Row label="Usados" value={share.used} tone="warning" />
      <Row label="Disponibles" value={share.available} tone="success" />
    </>
  );
}

export function BalanceBadges({ shares, remaining }: BalanceBadgesProps) {
  return (
    <div className="flex flex-col gap-1.5" aria-label="Días de vacaciones">
      {shares.map((share) => (
        <Share key={share.start} share={share} titled={shares.length > 1} />
      ))}
      {remaining && <Row label="Quedarían" value={remaining} tone="neutral" />}
    </div>
  );
}
