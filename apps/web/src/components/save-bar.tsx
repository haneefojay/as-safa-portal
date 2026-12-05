'use client';

import type * as React from 'react';
import { Button } from '@/components/ui/button';

/**
 * Sticks to the bottom of the screen while there are unsaved edits: what changed, Discard and the
 * tab's one primary action. The status line is a live region so screen readers hear it change.
 */
export function SaveBar({
  status,
  saveLabel,
  onSave,
  onDiscard,
  saving,
  disabled = false,
  hint,
}: {
  status: string;
  saveLabel: string;
  onSave: () => void;
  onDiscard: () => void;
  saving: boolean;
  disabled?: boolean;
  /** Why saving is disabled, e.g. "Fix 2 rows first." */
  hint?: React.ReactNode;
}) {
  return (
    <div className="sticky bottom-3 z-20 mt-4 flex flex-col gap-3 rounded-lg border border-line bg-paper p-3 shadow-2 sm:flex-row sm:items-center sm:justify-between sm:pl-4">
      <div className="grid gap-0.5" aria-live="polite">
        <p className="text-body font-semibold text-ink-900">{status}</p>
        {hint ? <p className="text-small text-danger-600">{hint}</p> : null}
      </div>
      <div className="flex gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
        <Button variant="secondary" onClick={onDiscard} disabled={saving}>
          Discard
        </Button>
        <Button onClick={onSave} loading={saving} disabled={disabled}>
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
