'use client';

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import type * as React from 'react';
import { type ChevronProps, DayPicker, getDefaultClassNames } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button';

function Chevron({ orientation, className }: ChevronProps) {
  const Icon =
    orientation === 'left'
      ? ChevronLeft
      : orientation === 'right'
        ? ChevronRight
        : orientation === 'up'
          ? ChevronUp
          : ChevronDown;
  return <Icon className={cn('size-4', className)} aria-hidden="true" />;
}

/** Month grid (react-day-picker) restyled to our tokens. Weeks start on Monday. */
export function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  const defaults = getDefaultClassNames();
  return (
    <DayPicker
      weekStartsOn={1}
      showOutsideDays={showOutsideDays}
      className={cn('p-1', className)}
      classNames={{
        root: cn(defaults.root, 'relative'),
        months: 'relative flex flex-col gap-4',
        month: 'flex flex-col gap-3',
        nav: 'absolute inset-x-0 top-0 flex items-center justify-between',
        button_previous: buttonVariants({ variant: 'ghost', size: 'icon' }),
        button_next: buttonVariants({ variant: 'ghost', size: 'icon' }),
        month_caption: 'flex h-11 items-center justify-center px-12',
        caption_label: 'text-body font-semibold',
        dropdowns: 'flex items-center gap-2',
        dropdown_root:
          'relative flex min-h-11 items-center rounded-sm border border-line-strong px-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600',
        dropdown: 'absolute inset-0 opacity-0',
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday: 'w-11 text-center text-micro text-ink-600',
        week: 'mt-1 flex w-full',
        day: 'relative size-11 p-0 text-center',
        day_button: cn(
          'inline-flex size-11 items-center justify-center rounded-md text-body tabular-nums',
          'hover:bg-brand-50 hover:text-brand-800',
        ),
        selected:
          '[&>button]:bg-brand-600 [&>button]:font-semibold [&>button]:text-white [&>button]:hover:bg-brand-700 [&>button]:hover:text-white',
        today: '[&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-brand-600',
        outside: 'text-ink-400',
        disabled: 'text-ink-400 opacity-50',
        hidden: 'invisible',
        ...classNames,
      }}
      components={{ Chevron }}
      {...props}
    />
  );
}
