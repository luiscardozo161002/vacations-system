import { useState } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from '../../utils/cn';
import { countDays, countWorkingDays, formatDayCount, formatWeekdayDate, isoWeekday, monthOf } from '../../utils/calendar';
import { Button } from '../atoms/Button';
import { control } from '../atoms/control';
import { Icon } from '../atoms/Icon';
import { Calendar } from './Calendar';
import { CheckboxRow } from './CheckboxRow';

const SATURDAY = 6;
const SUNDAY = 7;

const WEEKEND_DAYS = [
  { weekday: SATURDAY, key: 'includeSaturday', name: 'sábado' },
  { weekday: SUNDAY, key: 'includeSunday', name: 'domingo' },
] as const;

export interface DateRange {
  start: string;
  end: string;
  includeSaturday: boolean;
  includeSunday: boolean;
}

interface DateRangePickerProps {
  id: string;
  value: DateRange;
  onChange: (value: DateRange) => void;
  min?: string;
  workingWeekdays?: number[];
  invalid?: boolean;
  describedBy?: string;
}

const rangeLabel = ({ start, end }: DateRange) =>
  start === end ? formatWeekdayDate(start) : `${formatWeekdayDate(start)} – ${formatWeekdayDate(end)}`;

export function DateRangePicker({ id, value, onChange, min, workingWeekdays, invalid, describedBy }: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>(value);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthOf(value.start));

  const changeOpen = (opening: boolean) => {
    if (opening) {
      setDraft(value);
      setAnchor(null);
      setMonth(monthOf(value.start));
    }
    setOpen(opening);
  };

  const pick = (date: string) => {
    if (anchor === null) {
      setDraft((prev) => ({ ...prev, start: date, end: date }));
      setAnchor(date);
    } else {
      setDraft((prev) => ({ ...prev, ...(date < anchor ? { start: date, end: anchor } : { start: anchor, end: date }) }));
      setAnchor(null);
    }
  };

  const weekdayIn = ({ start, end }: DateRange, weekday: number) => countWorkingDays(start, end, [weekday]) > 0;
  const coveredWeekdays = (range: DateRange) =>
    workingWeekdays && [
      ...workingWeekdays.filter((weekday) => weekday < SATURDAY),
      ...WEEKEND_DAYS.filter(({ key }) => range[key]).map(({ weekday }) => weekday),
    ];
  const skippedNames = (range: DateRange) =>
    WEEKEND_DAYS.filter(({ weekday, key }) => workingWeekdays?.includes(weekday) && !range[key] && weekdayIn(range, weekday)).map(
      ({ name }) => name,
    );

  const draftWeekdays = coveredWeekdays(draft);
  const isRestDay = draftWeekdays ? (date: string) => !draftWeekdays.includes(isoWeekday(date)) : undefined;
  const dayCount = (range: DateRange) => {
    const weekdays = coveredWeekdays(range);
    const count = formatDayCount(weekdays ? countWorkingDays(range.start, range.end, weekdays) : countDays(range.start, range.end));
    const skipped = skippedNames(range);
    return skipped.length ? `${count}, sin ${skipped.join(' ni ')}` : count;
  };

  const accept = () => {
    onChange({
      ...draft,
      includeSaturday: draft.includeSaturday && weekdayIn(draft, SATURDAY),
      includeSunday: draft.includeSunday && weekdayIn(draft, SUNDAY),
    });
    setOpen(false);
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={changeOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          id={id}
          type="button"
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          className={cn(control, 'flex h-[38px] cursor-pointer items-center justify-between gap-2 px-3 text-left')}
        >
          <span>
            {rangeLabel(value)}
            <span className="ml-2 text-muted">{dayCount(value)}</span>
          </span>
          <span className="text-muted">
            <Icon name="calendar" />
          </span>
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-[60] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-md border border-line bg-surface p-3 shadow-md focus:outline-none"
        >
          <div className="mb-3 flex items-center justify-between rounded-md bg-subtle px-3 py-2.5 text-sm font-semibold text-fg">
            <span>{formatWeekdayDate(draft.start)}</span>
            <span className="text-xs font-medium text-muted">{dayCount(draft)}</span>
            <span>{formatWeekdayDate(draft.end)}</span>
          </div>
          <Calendar
            month={month}
            onMonthChange={setMonth}
            start={draft.start}
            end={draft.end}
            min={min}
            isRestDay={isRestDay}
            onPick={pick}
          />
          {isRestDay && <p className="mt-2 text-xs text-muted">Los días en rojo son descanso del turno y no se cuentan.</p>}
          {workingWeekdays &&
            WEEKEND_DAYS.map(({ key, name }) => (
              <CheckboxRow
                key={key}
                className="mt-3"
                checked={draft[key]}
                onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, [key]: checked === true }))}
              >
                Habilitar día {name} para este trabajador
              </CheckboxRow>
            ))}
          <Button className="mt-3 w-full" onClick={accept}>
            Aceptar
          </Button>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
