'use client';

import { ABSENT, SCORE_COMPONENTS, SCORE_LIMITS, type ScoreComponent } from '@asafa/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import * as React from 'react';
import { Combobox } from '@/components/combobox';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fullName, listName } from '@/lib/names';
import { cn } from '@/lib/utils';
import type { RowView } from './score-state';
import { COMPONENT_LABELS, RowStatusText } from './score-parts';

type ScoreCardsProps = {
  views: RowView[];
  readOnly: boolean;
  onEdit: (id: string, component: ScoreComponent, text: string) => void;
  /** The teacher moved to another student: save now. */
  onLeaveStudent: () => void;
};

/**
 * Keeps the focused field above the on-screen keyboard: when the keyboard opens it shrinks the
 * visual viewport, so the field is scrolled back into the middle of what is still visible.
 */
function useKeepFocusedInView(ref: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    const root = ref.current;
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!root) return;
    // Only move a focused field the keyboard actually hides: scrolling it back to the centre
    // on every viewport change would fight the teacher's own scrolling (the address bar
    // resizes the viewport as the page scrolls on phones).
    const reveal = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !root.contains(active)) return;
      const rect = active.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      if (rect.top < top || rect.bottom > bottom) active.scrollIntoView({ block: 'center' });
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onFocusIn = () => {
      clearTimeout(timer);
      // The keyboard animates in for ~250 ms; check once it has settled.
      timer = setTimeout(reveal, 300);
    };
    let lastHeight = viewport?.height ?? 0;
    const onResize = () => {
      const height = viewport?.height ?? 0;
      const shrank = height < lastHeight - 1;
      lastHeight = height;
      if (shrank) reveal();
    };
    root.addEventListener('focusin', onFocusIn);
    viewport?.addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      root.removeEventListener('focusin', onFocusIn);
      viewport?.removeEventListener('resize', onResize);
    };
  }, [ref]);
}

/**
 * Phone score entry (FE-4.1): one student per card, large numeric inputs, an ABS switch per
 * component (the numeric keyboard has no letters), Previous/Next and a jump-to-student search.
 */
export function ScoreCards({ views, readOnly, onEdit, onLeaveStudent }: ScoreCardsProps) {
  const [index, setIndex] = React.useState(0);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const focusFirstOnMove = React.useRef(false);
  useKeepFocusedInView(rootRef);

  const current = Math.min(index, Math.max(views.length - 1, 0));
  const view = views[current];

  const goTo = (next: number, focus = false) => {
    if (next < 0 || next >= views.length || next === current) return;
    onLeaveStudent();
    focusFirstOnMove.current = focus;
    setIndex(next);
  };

  React.useEffect(() => {
    if (!focusFirstOnMove.current) return;
    focusFirstOnMove.current = false;
    rootRef.current?.querySelector<HTMLInputElement>('input[data-col="0"]')?.focus();
  }, [current]);

  if (!view) return null;
  const name = fullName(view.row);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, col: number) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (col < SCORE_COMPONENTS.length - 1) {
      rootRef.current?.querySelector<HTMLInputElement>(`input[data-col="${col + 1}"]`)?.focus();
    } else {
      goTo(current + 1, true);
    }
  };

  return (
    <div ref={rootRef} className="grid gap-3">
      <label htmlFor="jump-to-student" className="sr-only">
        Go to student
      </label>
      <Combobox
        id="jump-to-student"
        options={views.map((v, i) => ({
          value: String(i),
          label: listName(v.row),
          description: v.row.admissionNumber,
          keywords: [v.row.admissionNumber],
        }))}
        value={String(current)}
        onValueChange={(value) => {
          if (value !== null) goTo(Number(value));
        }}
        searchPlaceholder="Search by name or Admission Number"
      />

      <Card className={cn('p-4', view.stale && 'border-warning-600/40 bg-warning-50')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-h3 text-ink-900">{name}</h2>
            <p className="text-small text-ink-600 tabular-nums">{view.row.admissionNumber}</p>
          </div>
          <RowStatusText view={view} className="pt-0.5" />
        </div>
        {view.stale ? (
          <p className="mt-2 text-small font-semibold text-warning-600">
            Updated elsewhere, check this row
          </p>
        ) : null}

        <div className="mt-4 grid gap-4">
          {SCORE_COMPONENTS.map((component, col) => {
            const text = view.texts[component];
            const absent = text === ABSENT;
            const error = view.errors[component];
            const inputId = `${view.id}-${component}-card`;
            const hintId = `${inputId}-hint`;
            return (
              <div key={component} className="grid gap-1.5">
                <label htmlFor={inputId} className="text-small font-semibold text-ink-600">
                  {COMPONENT_LABELS[component]}{' '}
                  <span className="font-normal">(out of {SCORE_LIMITS[component]})</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id={inputId}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    enterKeyHint="next"
                    autoComplete="off"
                    data-col={col}
                    readOnly={readOnly || absent}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? hintId : undefined}
                    value={absent ? 'ABS' : text}
                    onChange={(event) => onEdit(view.id, component, event.target.value)}
                    onKeyDown={(event) => onKeyDown(event, col)}
                    className={cn(
                      'h-14 w-0 min-w-0 flex-1 rounded-md border border-line-strong bg-subtle px-4 text-right text-h2 font-semibold tabular-nums text-ink-900',
                      'focus-visible:border-brand-600 focus-visible:bg-paper',
                      'read-only:bg-transparent aria-invalid:border-danger-600',
                    )}
                  />
                  <Button
                    type="button"
                    variant={absent ? 'primary' : 'secondary'}
                    className="h-14 w-20"
                    aria-pressed={absent}
                    aria-label={`${COMPONENT_LABELS[component]} ABS (absent)`}
                    disabled={readOnly}
                    onClick={() => onEdit(view.id, component, absent ? '' : ABSENT)}
                  >
                    ABS
                  </Button>
                </div>
                {error ? (
                  <p id={hintId} className="text-small font-semibold text-danger-600">
                    {error.message}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3">
          <div>
            <dt className="text-small text-ink-600">Total</dt>
            <dd className="text-stat tabular-nums text-ink-900">
              {view.entered > 0 ? view.total : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-small text-ink-600">Grade</dt>
            <dd className="text-stat text-ink-900">
              {view.grade ?? '—'}
              {view.remark ? (
                <span className="ml-2 text-small font-normal text-ink-600">{view.remark}</span>
              ) : null}
            </dd>
          </div>
        </dl>
      </Card>

      <div className="flex items-center justify-between gap-2">
        <Button variant="secondary" onClick={() => goTo(current - 1)} disabled={current === 0}>
          <ChevronLeft aria-hidden="true" />
          Previous
        </Button>
        <p className="text-small text-ink-600 tabular-nums">
          {current + 1} of {views.length}
        </p>
        <Button
          variant="secondary"
          onClick={() => goTo(current + 1)}
          disabled={current >= views.length - 1}
        >
          Next
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
