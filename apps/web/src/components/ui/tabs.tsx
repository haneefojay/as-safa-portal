'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const Tabs = TabsPrimitive.Root;

/** Scrolls the track so the selected tab is in view (only the track moves, never the page). */
function revealActive(list: HTMLElement): void {
  const active = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
  if (!active || list.scrollWidth <= list.clientWidth) return;
  const left = active.offsetLeft - list.offsetLeft;
  if (left < list.scrollLeft) list.scrollLeft = left - 4;
  else if (left + active.offsetWidth > list.scrollLeft + list.clientWidth) {
    list.scrollLeft = left + active.offsetWidth - list.clientWidth + 4;
  }
}

/**
 * Segmented tabs: a grey track with the selected tab as a white pill. Scrolls sideways on narrow
 * screens instead of wrapping, keeping the selected tab in view (FE-9.5: Settings has five).
 */
export function TabsList({
  className,
  ref,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  const own = React.useRef<HTMLDivElement>(null);
  React.useImperativeHandle(ref, () => own.current as HTMLDivElement);
  React.useEffect(() => {
    const list = own.current;
    if (!list) return;
    revealActive(list);
    const observer = new MutationObserver(() => revealActive(list));
    observer.observe(list, { subtree: true, attributeFilter: ['data-state'] });
    return () => observer.disconnect();
  }, []);
  return (
    <TabsPrimitive.List
      ref={own}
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
