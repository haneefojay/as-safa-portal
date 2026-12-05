'use client';

import { CircleAlert, CircleCheck, CloudUpload, LoaderCircle, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { SaveStatus } from './autosave';

/**
 * "Saving… / Saved 10:42 / Not saved, retry" (design system, score entry grid). A polite live
 * region, so screen readers hear the result of a save without losing their place.
 */
export function SaveIndicator({
  status,
  unsaved,
  invalid,
  onRetry,
  className,
}: {
  status: SaveStatus;
  /** Rows with edits the server has not confirmed. */
  unsaved: number;
  /** Rows held back because a value is not valid. */
  invalid: number;
  onRetry: () => void;
  className?: string;
}) {
  let tone = 'text-ink-600';
  let Icon = CloudUpload;
  let text: string;
  let retry = false;

  switch (status.kind) {
    case 'saving':
      Icon = LoaderCircle;
      text = 'Saving…';
      break;
    case 'error':
      tone = 'text-danger-600';
      Icon = CircleAlert;
      text = status.retryAt
        ? 'Not saved. Trying again shortly; your changes are kept on this device.'
        : `Not saved. ${status.message}`;
      retry = true;
      break;
    case 'locked':
      Icon = Lock;
      text = 'Read only';
      break;
    case 'saved':
      if (unsaved > invalid) {
        text = 'Unsaved changes';
      } else {
        tone = 'text-success-600';
        Icon = CircleCheck;
        text = `Saved ${formatTime(status.at.toISOString())}`;
      }
      break;
    case 'pending':
      text = 'Unsaved changes';
      break;
    case 'idle':
      text = unsaved > invalid ? 'Unsaved changes' : 'Saves as you type';
      break;
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      <p
        aria-live="polite"
        className={cn('flex items-center gap-1.5 text-small font-semibold', tone)}
      >
        <Icon
          aria-hidden="true"
          className={cn('size-4 shrink-0', status.kind === 'saving' && 'motion-safe:animate-spin')}
        />
        {text}
      </p>
      {invalid > 0 ? (
        <p className="text-small font-semibold text-danger-600">
          {invalid === 1 ? '1 row needs fixing' : `${invalid} rows need fixing`}
        </p>
      ) : null}
      {retry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry now
        </Button>
      ) : null}
    </div>
  );
}
