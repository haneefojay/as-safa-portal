'use client';

import { SCORE_COMPONENTS, SCORE_LIMITS, type ScoreComponent } from '@asafa/shared';
import * as React from 'react';
import { fullName, listName } from '@/lib/names';
import { cn } from '@/lib/utils';
import type { RowView } from './score-state';
import { COMPONENT_LABELS, RowStatusText } from './score-parts';

type ScoreGridProps = {
  views: RowView[];
  readOnly: boolean;
  onEdit: (id: string, component: ScoreComponent, text: string) => void;
  /** Focus left a row: save now. */
  onRowBlur: () => void;
};

const COLS = SCORE_COMPONENTS.length;

/**
 * Desktop and tablet score entry (design system "Score entry grid"). Enter moves right, then to
 * the next row; Tab does the same natively; arrow keys move between cells; `a` or `abs` = ABS.
 */
export function ScoreGrid({ views, readOnly, onEdit, onRowBlur }: ScoreGridProps) {
  const tableRef = React.useRef<HTMLTableElement>(null);

  const focusCell = (row: number, col: number) => {
    const input = tableRef.current?.querySelector<HTMLInputElement>(
      `input[data-row="${row}"][data-col="${col}"]`,
    );
    if (!input) return false;
    input.focus();
    input.select();
    return true;
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => {
    const input = event.currentTarget;
    const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
    const atEnd = input.selectionStart === input.value.length;
    const allSelected = input.selectionStart === 0 && input.selectionEnd === input.value.length;
    let target: [number, number] | null = null;

    switch (event.key) {
      case 'Enter':
        target = event.shiftKey
          ? col > 0
            ? [row, col - 1]
            : [row - 1, COLS - 1]
          : col < COLS - 1
            ? [row, col + 1]
            : [row + 1, 0];
        break;
      case 'ArrowDown':
        target = [row + 1, col];
        break;
      case 'ArrowUp':
        target = [row - 1, col];
        break;
      case 'ArrowRight':
        if (atEnd || allSelected) target = col < COLS - 1 ? [row, col + 1] : [row + 1, 0];
        break;
      case 'ArrowLeft':
        if (atStart || allSelected) target = col > 0 ? [row, col - 1] : [row - 1, COLS - 1];
        break;
    }
    if (!target) return;
    if (focusCell(target[0], target[1]) || event.key === 'Enter') event.preventDefault();
  };

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-paper shadow-1">
      <table ref={tableRef} className="w-full text-body">
        <caption className="sr-only">Scores</caption>
        <thead className="sticky top-0 z-10 bg-subtle text-left text-small text-ink-600">
          <tr>
            <th scope="col" className="w-10 px-3 py-2.5 text-right font-semibold">
              <span className="sr-only">Number</span>
            </th>
            <th scope="col" className="px-3 py-2.5 font-semibold">
              Student
            </th>
            {SCORE_COMPONENTS.map((c) => (
              <th key={c} scope="col" className="w-24 px-2 py-2.5 text-right font-semibold">
                {COMPONENT_LABELS[c]}{' '}
                <span className="font-normal tabular-nums">/{SCORE_LIMITS[c]}</span>
              </th>
            ))}
            <th scope="col" className="w-16 px-2 py-2.5 text-right font-semibold">
              Total
            </th>
            <th scope="col" className="w-16 px-2 py-2.5 text-center font-semibold">
              Grade
            </th>
            <th scope="col" className="px-3 py-2.5 font-semibold">
              Status
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {views.map((view, rowIndex) => {
            const name = fullName(view.row);
            return (
              <tr
                key={view.id}
                className={cn(
                  'align-top',
                  view.stale && 'bg-warning-50',
                  !view.stale && view.invalid && 'bg-danger-50/50',
                )}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) onRowBlur();
                }}
              >
                <td className="px-3 py-3 text-right text-small text-ink-600 tabular-nums">
                  {rowIndex + 1}
                </td>
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  <span className="block font-semibold text-ink-900">{listName(view.row)}</span>
                  <span className="block text-small text-ink-600 tabular-nums">
                    {view.row.admissionNumber}
                  </span>
                  {view.stale ? (
                    <span className="block text-small font-semibold text-warning-600">
                      Updated elsewhere, check this row
                    </span>
                  ) : null}
                </th>
                {SCORE_COMPONENTS.map((component, col) => {
                  const error = view.errors[component];
                  const hintId = `${view.id}-${component}-hint`;
                  return (
                    <td key={component} className="px-2 py-2 text-right">
                      <input
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={`${COMPONENT_LABELS[component]} for ${name}`}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? hintId : undefined}
                        readOnly={readOnly}
                        data-row={rowIndex}
                        data-col={col}
                        value={view.texts[component]}
                        onChange={(event) => onEdit(view.id, component, event.target.value)}
                        onFocus={(event) => event.target.select()}
                        onKeyDown={(event) => onKeyDown(event, rowIndex, col)}
                        className={cn(
                          'h-10 w-16 rounded-md border border-line-strong bg-subtle px-2 text-right text-control tabular-nums text-ink-900',
                          'transition-[border-color,background-color] duration-150 ease-out',
                          'hover:border-ink-600 focus-visible:border-brand-600 focus-visible:bg-paper',
                          'read-only:border-line read-only:bg-transparent read-only:hover:border-line',
                          'aria-invalid:border-danger-600 aria-invalid:bg-paper',
                        )}
                      />
                      {error ? (
                        <span
                          id={hintId}
                          className="mt-0.5 block text-micro font-semibold text-danger-600"
                        >
                          {error.short}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
                <td className="px-2 py-3 text-right font-semibold text-ink-900 tabular-nums">
                  {view.entered > 0 ? view.total : '—'}
                </td>
                <td className="px-2 py-3 text-center font-semibold text-ink-900">
                  {view.grade ?? '—'}
                </td>
                <td className="px-3 py-3">
                  <RowStatusText view={view} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
