'use client';

import { Switch as SwitchPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-line-strong bg-line',
        "transition-colors duration-150 ease-out before:absolute before:-inset-2.5 before:content-['']",
        'data-[state=checked]:border-brand-700 data-[state=checked]:bg-brand-700',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block size-5 rounded-full bg-paper shadow-1 ring-1 ring-line-strong',
          'translate-x-px transition-transform duration-150 ease-out data-[state=checked]:translate-x-[21px] data-[state=checked]:ring-brand-700',
        )}
      />
    </SwitchPrimitive.Root>
  );
}
