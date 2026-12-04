import type * as React from 'react';
import { cn } from '@/lib/utils';

export const controlClasses = [
  // Soft-filled, rounded field; the border keeps 3:1 against white (WCAG 1.4.11).
  // 16px text so iPhones do not zoom into the field on focus.
  'w-full min-w-0 rounded-md border border-line-strong bg-subtle text-control text-ink-900',
  'transition-[border-color,background-color] duration-150 ease-out',
  'placeholder:text-ink-400 hover:border-ink-600',
  // Focus uses the global ring (brand-600, 2px, offset 2px) plus a brand border and white fill.
  'focus-visible:border-brand-600 focus-visible:bg-paper',
  'disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-400',
  'aria-invalid:border-danger-600 aria-invalid:hover:border-danger-600',
].join(' ');

export function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return <input type={type} className={cn(controlClasses, 'h-12 px-3.5', className)} {...props} />;
}
