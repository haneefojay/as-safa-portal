import type * as React from 'react';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  /** One short sentence: "No students in JSS2 A yet." */
  title: string;
  description?: React.ReactNode;
  /** One action that fixes the emptiness: "Add student". */
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
};

export function EmptyState({ title, description, action, icon, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed border-line-strong/50 bg-paper px-4 py-12 text-center',
        className,
      )}
    >
      {icon ? (
        <div className="mb-1 text-brand-500 [&_svg]:size-6" aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <p className="text-h3">{title}</p>
      {description ? <p className="max-w-sm text-small text-ink-600">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
