import { CircleHelp } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * FE-9.4: a short, closed-by-default "How this works" on the trickiest screens (score entry,
 * SS subject selection, publishing). A plain `<details>`, so it works without JavaScript and
 * costs nothing until opened. Keep it to a few lines in the screen's own words; longer help
 * belongs in the admin or teacher guide.
 */
export function HowItWorks({
  title = 'How this works',
  children,
  className,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <details className={cn('rounded-lg border border-line bg-paper text-small', className)}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 font-semibold text-ink-900">
        <CircleHelp className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
        {title}
      </summary>
      <div className="grid gap-2 px-4 pb-4 text-ink-600 [&_strong]:font-semibold [&_strong]:text-ink-900 [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </details>
  );
}
