'use client';

import * as React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** Radix Select has no empty value, so "no filter" travels as this sentinel. */
const ALL = '__all__';

type FilterSelectProps = {
  /** Visible label above the select: "Class". */
  label: string;
  /** Current value; empty string means "all". */
  value: string;
  onValueChange: (value: string) => void;
  /** Wording of the "no filter" option: "All classes". */
  allLabel: string;
  options: { value: string; label: string }[];
  className?: string;
};

/** A labelled list filter (class, status, department). */
export function FilterSelect({
  label,
  value,
  onValueChange,
  allLabel,
  options,
  className,
}: FilterSelectProps) {
  const id = React.useId();
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label htmlFor={id} className="text-small font-semibold text-ink-600">
        {label}
      </label>
      <Select
        value={value || ALL}
        onValueChange={(next) => onValueChange(next === ALL ? '' : next)}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
