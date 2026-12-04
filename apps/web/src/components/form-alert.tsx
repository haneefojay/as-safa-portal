import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A form-level error (wrong login details, server down), above the fields. `role="alert"` so it
 * is read out as soon as it appears; field errors stay under their fields.
 */
export function FormAlert({ message, className }: { message: string | null; className?: string }) {
  return (
    <div role="alert" className={cn(!message && 'hidden', className)}>
      {message ? (
        <p className="flex items-start gap-2 rounded-md border border-danger-600/30 bg-danger-50 px-3.5 py-3 text-small text-danger-700">
          <CircleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </p>
      ) : null}
    </div>
  );
}
