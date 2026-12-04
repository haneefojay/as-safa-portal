import { Check, Circle } from 'lucide-react';
import type { ChecklistItem } from '@/lib/password-checklist';
import { cn } from '@/lib/utils';

/**
 * Live list of the new-password rules under the field. Not a live region: announcing every
 * keystroke is noise. Screen-reader users hear "done" or "not yet" when they read the list, and
 * the field's error on submit says what is still wrong.
 */
export function PasswordChecklist({ items, id }: { items: ChecklistItem[]; id?: string }) {
  return (
    <ul id={id} className="grid gap-1 text-small" aria-label="Your new password needs">
      {items.map((item) => (
        <li
          key={item.id}
          className={cn('flex items-center gap-2', item.met ? 'text-success-600' : 'text-ink-600')}
        >
          {item.met ? (
            <Check className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Circle className="size-4 shrink-0 opacity-60" aria-hidden="true" />
          )}
          <span>
            {item.label}
            <span className="sr-only">{item.met ? ': done' : ': not yet'}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
