'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export const Tabs = TabsPrimitive.Root;

/**
 * Segmented tabs: a grey track with the selected tab as a white pill. Scrolls sideways on narrow
 * screens instead of wrapping.
 */
export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-subtle p-1 ring-1 ring-line ring-inset [scrollbar-width:none]',
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md px-3.5 text-small font-semibold text-ink-600 pointer-fine:min-h-9',
        'transition-[background-color,color,box-shadow] duration-150 ease-out hover:text-ink-900',
        'data-[state=active]:bg-paper data-[state=active]:text-brand-700 data-[state=active]:shadow-1',
        '[&_svg]:size-4 [&_svg]:shrink-0',
        'focus-visible:outline-offset-[-2px] disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('pt-5', className)} {...props} />;
}
