import type { ReactNode } from 'react';
import type { NoticePreview } from '@vacations/sdk';
import { cva } from 'class-variance-authority';
import { formatDaysHours } from '../../../utils/format';
import { CheckboxRow } from '../../../components/molecules/CheckboxRow';
import { BalanceBadges } from './BalanceBadges';

interface BreakdownBoxProps {
  preview: NoticePreview | null;
  verb?: string;
  placeholder?: string;
  onAdvance?: () => void;
}

const box = cva('-mt-1.5 mb-4 rounded-md border border-line p-3 text-[12.5px] leading-[1.6] [&_strong]:font-semibold', {
  variants: {
    tone: {
      neutral: 'bg-subtle text-fg',
      danger: 'bg-danger text-danger-fg',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

const Box = ({ tone, children }: { tone?: 'neutral' | 'danger'; children: ReactNode }) => (
  <div role={tone === 'danger' ? 'alert' : 'status'} className={box({ tone })}>
    {children}
  </div>
);

export function BreakdownBox({ preview, verb = 'Vas a tomar', placeholder, onAdvance }: BreakdownBoxProps) {
  if (!preview) return <Box>{placeholder}</Box>;

  const { breakdown, balance, error } = preview;

  if (!breakdown) {
    return <Box tone="danger">{error?.message}</Box>;
  }

  const taken = formatDaysHours(breakdown.days, breakdown.hours);
  const badges = balance && (
    <div className="mt-2 text-fg">
      <BalanceBadges
        total={balance.total_days}
        advanced={balance.advanced_days}
        periodEnd={balance.period_end}
        used={balance.used}
        available={balance.available}
        remaining={preview.affects_balance ? balance.remaining : null}
      />
    </div>
  );

  const advanceOption = onAdvance && balance?.advanced_days === 0 && error?.code === 'INSUFFICIENT_BALANCE' && (
    <CheckboxRow className="mt-3 mb-0" checked={false} onCheckedChange={onAdvance}>
      Tomar los días del siguiente periodo
    </CheckboxRow>
  );

  if (error?.code === 'INSUFFICIENT_BALANCE' && balance) {
    return (
      <Box tone="danger">
        <strong>Esta solicitud excede los días de vacaciones disponibles.</strong>
        <br />
        {verb}: {taken}.
        <br />
        Turno de {breakdown.daily_hours} h por día.
        {badges}
        {advanceOption}
      </Box>
    );
  }

  if (error) {
    return (
      <Box tone="danger">
        <strong>{error.message}.</strong>
        {(breakdown.days > 0 || breakdown.hours > 0) && (
          <>
            <br />
            {verb}: {taken}.
          </>
        )}
      </Box>
    );
  }

  return (
    <Box>
      {verb}: <strong>{taken}</strong>.
      {!preview.affects_balance && (
        <>
          <br />
          Este motivo no descuenta de las vacaciones.
        </>
      )}
      {badges}
    </Box>
  );
}
