import type * as React from 'react';
import { cn } from '@/lib/utils';

export const controlClasses = [
  'w-full min-w-0 rounded-sm border border-line-strong bg-paper text-body text-ink-900',
  'transition-[border-color,box-shadow] duration-150 ease-out',
  'placeholder:text-ink-400 hover:border-ink-600',
  // Focus uses the global ring (brand-700, 2px, offset 2px) plus a brand border.
  'focus-visible:border-brand-700',
  'disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-400',
  'aria-invalid:border-danger-600 aria-invalid:hover:border-danger-600',
].join(' ');

export function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return <input type={type} className={cn(controlClasses, 'h-11 px-3', className)} {...props} />;
}
