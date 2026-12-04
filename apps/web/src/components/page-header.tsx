import type * as React from 'react';
import { cn } from '@/lib/utils';

type PageHeaderProps = {
  title: string;
  /** A small icon after the title (lucide, decorative). */
  icon?: React.ReactNode;
  description?: React.ReactNode;
  /** Breadcrumbs or a back link, shown above the title. */
  context?: React.ReactNode;
  /** The page's primary action (and at most one or two secondary ones). */
  actions?: React.ReactNode;
  className?: string;
};

/**
 * Short brand bar, title (with an optional icon) and one-line description on the left; the
 * primary action on the right. On phones the actions go full width under the title.
 */
export function PageHeader({
  title,
  icon,
  description,
  context,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        {context ? (
          <div className="mb-3 text-small text-ink-600">{context}</div>
        ) : (
          <div className="mb-3 h-1 w-10 rounded-full bg-brand-600" aria-hidden="true" />
        )}
        <h1 className="flex items-center gap-2.5 text-h1 text-pretty">
          {title}
          {icon ? (
            <span className="text-brand-500 [&_svg]:size-6" aria-hidden="true">
              {icon}
            </span>
          ) : null}
        </h1>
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
