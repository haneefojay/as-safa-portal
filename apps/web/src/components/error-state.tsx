'use client';

import { CircleAlert, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ErrorStateProps = {
  /** What happened: "Could not load students." */
  title?: string;
  /** What to do, usually from friendlyMessage(error). */
  description?: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
};

export function ErrorState({
  title = 'Could not load this.',
  description = 'Check your connection, then try again.',
  onRetry,
  retrying = false,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start gap-3 rounded-md border border-danger-600/30 bg-danger-50 p-4 sm:flex-row sm:items-center',
        className,
      )}
    >
      <CircleAlert className="size-5 shrink-0 text-danger-600" aria-hidden="true" />
      <div className="grid flex-1 gap-0.5">
        <p className="font-semibold text-ink-900">{title}</p>
        <p className="text-small text-ink-600">{description}</p>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" loading={retrying} onClick={onRetry}>
          <RotateCw aria-hidden="true" />
          Try again
        </Button>
      ) : null}
    </div>
  );
}
