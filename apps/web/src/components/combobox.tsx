'use client';

import { Check, ChevronsUpDown } from 'lucide-react';
import * as React from 'react';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { controlClasses } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type ComboboxOption = {
  value: string;
  label: string;
  /** Second line, e.g. a teacher's Teacher ID or a class's level. */
  description?: string;
  /** Extra words to match when searching. */
  keywords?: string[];
};

type ComboboxProps = {
  options: ComboboxOption[];
  value: string | null;
  onValueChange: (value: string | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Adds a "Clear selection" option for optional fields. */
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  /** Called when the picker closes (react-hook-form's `onBlur`, for touched state). */
  onBlur?: () => void;
} & Pick<React.ComponentProps<'button'>, 'id' | 'aria-describedby' | 'aria-invalid' | 'ref'>;

/** Searchable picker for classes, subjects and teachers. */
export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = 'Choose…',
  searchPlaceholder = 'Search…',
  emptyText = 'Nothing matches that search.',
  clearable = false,
  disabled,
  onBlur,
  className,
  ...triggerProps
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const selected = options.find((option) => option.value === value) ?? null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onBlur?.();
      }}
    >
      <PopoverTrigger asChild>
        <button
          // A plain button (Radix adds aria-expanded and aria-controls); the search box inside is
          // the real combobox, so screen readers are not told this button is one.
          type="button"
          disabled={disabled}
          className={cn(
            controlClasses,
            'flex h-12 items-center justify-between gap-2 px-3.5 text-left',
            !selected && 'text-ink-400',
            className,
          )}
          {...triggerProps}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-ink-600" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0">
        <Command>
          <CommandInput placeholder={searchPlaceholder} aria-label={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {options.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={[option.label, ...(option.keywords ?? [])]}
                onSelect={() => {
                  onValueChange(option.value);
                  setOpen(false);
                  onBlur?.();
                }}
              >
                <Check
                  className={cn(
                    'size-4 shrink-0 text-brand-600',
                    option.value === value ? 'opacity-100' : 'opacity-0',
                  )}
                  aria-hidden="true"
                />
                <span className="grid">
                  <span>{option.label}</span>
                  {option.description ? (
                    <span className="text-small text-ink-600">{option.description}</span>
                  ) : null}
                </span>
              </CommandItem>
            ))}
            {clearable && selected ? (
              <CommandItem
                value="__clear__"
                keywords={['clear', 'none']}
                onSelect={() => {
                  onValueChange(null);
                  setOpen(false);
                  onBlur?.();
                }}
                className="border-t border-line text-ink-600"
              >
                <span className="size-4 shrink-0" aria-hidden="true" />
                Clear selection
              </CommandItem>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
