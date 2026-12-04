import type * as React from 'react';
import { cn } from '@/lib/utils';

type PageHeaderProps = {
  title: string;
  description?: React.ReactNode;
  /** Breadcrumbs or a back link, shown above the title. */
  context?: React.ReactNode;
  /** The page's primary action (and at most one or two secondary ones). */
  actions?: React.ReactNode;
  className?: string;
};

/** Title left, primary action right; on phones the action goes full width under the title. */
export function PageHeader({ title, description, context, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        {context ? <div className="mb-2 text-small text-ink-600">{context}</div> : null}
        <h1 className="text-h1 text-pretty">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-prose text-body text-ink-600">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center [&>*]:w-full sm:[&>*]:w-auto">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
