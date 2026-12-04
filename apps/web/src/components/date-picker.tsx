'use client';

import { CalendarDays } from 'lucide-react';
import * as React from 'react';
import { Calendar } from '@/components/ui/calendar';
import { controlClasses } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { displayDateToIso, isoDateToDisplay, isoDateToLocal, localToIsoDate } from '@/lib/dates';
import { cn } from '@/lib/utils';

type DatePickerProps = Omit<
  React.ComponentProps<'input'>,
  'value' | 'defaultValue' | 'onChange' | 'type'
> & {
  /** `YYYY-MM-DD` or an empty string. */
  value: string;
  /** `YYYY-MM-DD` when the typed date is real, otherwise `null` (with the raw text). */
  onValueChange: (isoDate: string | null, raw: string) => void;
  /** Earliest and latest months the calendar offers (e.g. dates of birth). */
  fromYear?: number;
  toYear?: number;
};

/**
 * Typing DD/MM/YYYY is fastest for dates of birth on a phone; the calendar button helps for
 * term dates. Shows DD/MM/YYYY, hands the form `YYYY-MM-DD` (ADR-0004).
 */
export function DatePicker({
  value,
  onValueChange,
  fromYear,
  toYear,
  className,
  onBlur,
  disabled,
  ...props
}: DatePickerProps) {
  const [text, setText] = React.useState(() => isoDateToDisplay(value));
  const [lastValue, setLastValue] = React.useState(value);
  const [open, setOpen] = React.useState(false);

  if (value !== lastValue) {
    setLastValue(value);
    if (value !== displayDateToIso(text)) setText(isoDateToDisplay(value));
  }

  function commit(raw: string) {
    setText(raw);
    const iso = displayDateToIso(raw);
    setLastValue(iso ?? '');
    onValueChange(iso, raw);
  }

  const selected = value ? (isoDateToLocal(value) ?? undefined) : undefined;
  const now = new Date();

  return (
    <div className={cn('relative', className)}>
      <input
        type="text"
        inputMode="numeric"
        placeholder="DD/MM/YYYY"
        autoComplete="off"
        className={cn(controlClasses, 'h-12 pr-12 pl-3.5 tabular-nums')}
        value={text}
        disabled={disabled}
        onChange={(event) => commit(event.target.value)}
        onBlur={(event) => {
          const iso = displayDateToIso(text);
          if (iso) setText(isoDateToDisplay(iso));
          onBlur?.(event);
        }}
        {...props}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className="absolute top-0 right-0 inline-flex size-12 items-center justify-center rounded-r-md text-ink-600 hover:text-brand-600 disabled:opacity-50"
          >
            <CalendarDays className="size-5" aria-hidden="true" />
            <span className="sr-only">Choose date from calendar</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto">
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected}
            captionLayout={fromYear || toYear ? 'dropdown' : 'label'}
            startMonth={fromYear ? new Date(fromYear, 0) : undefined}
            endMonth={toYear ? new Date(toYear, 11) : new Date(now.getFullYear() + 1, 11)}
            onSelect={(date) => {
              if (!date) return;
              const iso = localToIsoDate(date);
              setText(isoDateToDisplay(iso));
              setLastValue(iso);
              onValueChange(iso, isoDateToDisplay(iso));
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
