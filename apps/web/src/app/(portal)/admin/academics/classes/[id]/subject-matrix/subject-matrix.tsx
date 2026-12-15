'use client';

import type { SubjectMatrix as Matrix, UpdateSubjectMatrixRequest } from '@asafa/shared';
import { CopyCheck, History } from 'lucide-react';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/components/ui/sonner';
import { isApiError } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { fullName, listName } from '@/lib/names';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';
import { HowItWorks } from '@/components/how-it-works';
import { SaveBar } from '@/components/save-bar';
import {
  type Draft,
  type MatrixColumn,
  type MatrixRow,
  buildPayload,
  canCopyPrevious,
  changedRows,
  checkRow,
  copyPrevious,
  copyPreviousForAll,
  draftFrom,
  isRowChanged,
  matrixColumns,
  rowErrorsFrom,
  toggle,
} from './matrix-state';

type SubjectMatrixProps = {
  matrix: Matrix;
  /** `PUT /classes/:id/subject-matrix`; resolves with the saved matrix. */
  save: (payload: UpdateSubjectMatrixRequest) => Promise<Matrix>;
  onDirtyChange?: (dirty: boolean) => void;
};

/**
 * FE-2.3 SS subject selection: students (rows) × the class's subjects (columns). Ticks are kept
 * locally and checked against the choose-one groups as you go; Save sends the changed rows in one
 * all-or-nothing request and shows any row the API refuses.
 */
export function SubjectMatrix({ matrix: initial, save, onDirtyChange }: SubjectMatrixProps) {
  const [matrix, setMatrix] = React.useState(initial);
  const [draft, setDraft] = React.useState<Draft>(() => draftFrom(initial));
  const [rowErrors, setRowErrors] = React.useState<ReadonlyMap<string, string>>(new Map());
  const [saving, setSaving] = React.useState(false);
  const [scoresAt, setScoresAt] = React.useState<number | null>(null);
  const wide = useMediaQuery('(min-width: 640px)');

  const changed = changedRows(matrix, draft);
  const conflicted = matrix.rows.filter(
    (row) => checkRow(matrix, draft, row.enrollmentId).conflicts.length > 0,
  ).length;
  const dirty = changed.length > 0;
  React.useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const onToggle = React.useCallback(
    (enrollmentId: string, subjectId: string, checked: boolean) => {
      setDraft((old) => toggle(matrix, old, enrollmentId, subjectId, checked));
      setRowErrors((old) => {
        if (!old.has(enrollmentId)) return old;
        const next = new Map(old);
        next.delete(enrollmentId);
        return next;
      });
    },
    [matrix],
  );
  const onCopy = React.useCallback(
    (row: MatrixRow) => setDraft((old) => copyPrevious(matrix, old, row)),
    [matrix],
  );

  async function submit(force: boolean) {
    const payload = buildPayload(matrix, draft, force);
    setSaving(true);
    try {
      const saved = await save(payload);
      setMatrix(saved);
      setDraft(draftFrom(saved));
      setRowErrors(new Map());
      setScoresAt(null);
      const count = payload.rows.length;
      toast.success(`Subjects saved for ${count} ${count === 1 ? 'student' : 'students'}.`);
    } catch (error) {
      const errors = rowErrorsFrom(error, payload);
      setRowErrors(errors);
      if (!force && isApiError(error) && error.code === 'SUBJECT_HAS_RESULTS') {
        setScoresAt(errors.size);
      } else if (force) {
        throw error;
      } else {
        toast.error(
          errors.size > 0
            ? `Nothing was saved. Fix the ${errors.size === 1 ? 'row' : `${errors.size} rows`} marked below.`
            : friendlyMessage(error),
        );
      }
    } finally {
      setSaving(false);
    }
  }

  const columns = matrixColumns(matrix);
  const copyable = matrix.rows.filter((row) => canCopyPrevious(matrix, draft, row)).length;

  if (matrix.subjects.length === 0) {
    return (
      <p className="text-body text-ink-600">
        This class has no subjects for the session yet. Add them under Subjects first.
      </p>
    );
  }

  return (
    <div className="grid gap-4">
      <HowItWorks title="How subject selection works">
        <ul>
          <li>
            Tick the subjects each student takes this session. A student appears on a subject’s
            score sheet and report card only if it is ticked here.
          </li>
          <li>
            Subjects under a blue top line are a <strong>choose-one group</strong> (for example
            Agric or Fishery): a student takes at most one. Two from one group cannot be saved, and
            a student with none from a group is flagged.
          </li>
          <li>
            “Copy previous session for all” ticks the same subjects as last session for every
            student who had them. Check the result before saving.
          </li>
          <li>
            Nothing is saved until you press <strong>Save subjects</strong>. Unticking a subject
            that already has scores asks first, because saving deletes those scores.
          </li>
        </ul>
      </HowItWorks>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-body text-ink-600">
          Tick each student’s subjects. Groups marked with a blue top line are choose-one.
        </p>
        <Button
          variant="secondary"
          disabled={copyable === 0}
          onClick={() => setDraft((old) => copyPreviousForAll(matrix, old))}
        >
          <CopyCheck aria-hidden="true" />
          Copy previous session for all
          {copyable > 0 ? (
            <>
              {' '}
              <span className="tabular-nums">({copyable})</span>
            </>
          ) : null}
        </Button>
      </div>

      {wide ? (
        <MatrixTable
          matrix={matrix}
          columns={columns}
          draft={draft}
          rowErrors={rowErrors}
          onToggle={onToggle}
          onCopy={onCopy}
        />
      ) : (
        <div className="grid gap-3">
          {matrix.rows.map((row) => (
            <StudentCard
              key={row.enrollmentId}
              matrix={matrix}
              columns={columns}
              row={row}
              chosen={draft.get(row.enrollmentId) ?? []}
              changed={isRowChanged(matrix, draft, row)}
              canCopy={canCopyPrevious(matrix, draft, row)}
              error={rowErrors.get(row.enrollmentId)}
              onToggle={onToggle}
              onCopy={onCopy}
            />
          ))}
        </div>
      )}

      {dirty ? (
        <SaveBar
          status={`${changed.length} ${changed.length === 1 ? 'student' : 'students'} changed, not saved`}
          hint={
            conflicted > 0
              ? `Fix ${conflicted === 1 ? 'the row' : `${conflicted} rows`} with two subjects from one group first.`
              : undefined
          }
          saveLabel="Save subjects"
          saving={saving}
          disabled={conflicted > 0}
          onSave={() => void submit(false)}
          onDiscard={() => {
            setDraft(draftFrom(matrix));
            setRowErrors(new Map());
          }}
        />
      ) : null}

      <ConfirmDialog
        open={scoresAt !== null}
        onOpenChange={(open) => {
          if (!open) setScoresAt(null);
        }}
        destructive
        title="Remove subjects that already have scores?"
        description={`${scoresAt ?? 0} ${scoresAt === 1 ? 'student loses a subject' : 'students lose subjects'} that already ${scoresAt === 1 ? 'has' : 'have'} scores (marked “Has scores.”). Saving deletes those scores; the audit log keeps a record.`}
        acknowledgement="I understand these scores will be deleted."
        confirmLabel="Save and delete scores"
        onConfirm={() => submit(true)}
      />
    </div>
  );
}

type RowProps = {
  matrix: Matrix;
  columns: MatrixColumn[];
  row: MatrixRow;
  chosen: readonly string[];
  changed: boolean;
  canCopy: boolean;
  error: string | undefined;
  onToggle: (enrollmentId: string, subjectId: string, checked: boolean) => void;
  onCopy: (row: MatrixRow) => void;
};

/** Errors (red) first, then the API's refusal, then warnings (amber). */
function RowMessages({
  matrix,
  row,
  chosen,
  error,
}: Pick<RowProps, 'matrix' | 'row' | 'chosen' | 'error'>) {
  const check = checkRow(matrix, new Map([[row.enrollmentId, chosen]]), row.enrollmentId);
  const messages = [
    ...check.conflicts.map((text) => ({ text, tone: 'danger' as const })),
    ...(error ? [{ text: error, tone: 'danger' as const }] : []),
    ...check.warnings.map((text) => ({ text, tone: 'warning' as const })),
  ];
  if (messages.length === 0) return null;
  return (
    <ul className="grid gap-0.5">
      {messages.map((message) => (
        <li
          key={message.text}
          className={cn(
            'text-small',
            message.tone === 'danger' ? 'text-danger-600' : 'text-warning-600',
          )}
        >
          {message.text}
        </li>
      ))}
    </ul>
  );
}

function CopyButton({ row, canCopy, onCopy }: Pick<RowProps, 'row' | 'canCopy' | 'onCopy'>) {
  if (row.previousSubjectIds.length === 0) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={!canCopy}
      onClick={() => onCopy(row)}
      className="-ml-2 w-fit"
    >
      <History aria-hidden="true" />
      Copy previous <span className="sr-only">session’s subjects for {fullName(row)}</span>
    </Button>
  );
}

function MatrixTable({
  matrix,
  columns,
  draft,
  rowErrors,
  onToggle,
  onCopy,
}: {
  matrix: Matrix;
  columns: MatrixColumn[];
  draft: Draft;
  rowErrors: ReadonlyMap<string, string>;
  onToggle: RowProps['onToggle'];
  onCopy: RowProps['onCopy'];
}) {
  const hasGroups = columns.some((column) => column.kind === 'group');
  return (
    <Card className="overflow-hidden">
      <div className="relative max-h-[70vh] overflow-auto">
        <table className="w-max min-w-full border-separate border-spacing-0 text-small">
          <caption className="sr-only">Subjects each student offers</caption>
          <thead className="sticky top-0 z-20 bg-subtle">
            <tr>
              <th
                scope="col"
                rowSpan={hasGroups ? 2 : 1}
                className="sticky left-0 z-30 min-w-60 border-r border-b border-line bg-subtle px-4 py-2 text-left align-bottom font-semibold text-ink-600"
              >
                Student
              </th>
              {columns.map((column) =>
                column.kind === 'subject' ? (
                  <SubjectHeader
                    key={column.subject.subjectId}
                    name={column.subject.name}
                    rowSpan={hasGroups ? 2 : 1}
                  />
                ) : (
                  <th
                    key={column.group.id}
                    scope="colgroup"
                    colSpan={column.subjects.length}
                    className="border-t-[3px] border-b border-l border-t-brand-600 border-b-line border-l-line bg-brand-50 px-2 py-1.5 text-center font-semibold text-brand-800"
                  >
                    {column.group.name}
                    <span className="block text-micro font-normal text-brand-700">choose one</span>
                  </th>
                ),
              )}
            </tr>
            {hasGroups ? (
              <tr>
                {columns.flatMap((column) =>
                  column.kind === 'group'
                    ? column.subjects.map((subject, index) => (
                        <SubjectHeader
                          key={subject.subjectId}
                          name={subject.name}
                          inGroup
                          first={index === 0}
                        />
                      ))
                    : [],
                )}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <MatrixTableRow
                key={row.enrollmentId}
                matrix={matrix}
                columns={columns}
                row={row}
                chosen={draft.get(row.enrollmentId) ?? []}
                changed={isRowChanged(matrix, draft, row)}
                canCopy={canCopyPrevious(matrix, draft, row)}
                error={rowErrors.get(row.enrollmentId)}
                onToggle={onToggle}
                onCopy={onCopy}
              />
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SubjectHeader({
  name,
  rowSpan,
  inGroup = false,
  first = false,
}: {
  name: string;
  rowSpan?: number;
  inGroup?: boolean;
  first?: boolean;
}) {
  return (
    <th
      scope="col"
      rowSpan={rowSpan}
      className={cn(
        'w-24 max-w-24 border-b border-line px-2 py-2 text-center align-bottom leading-tight font-semibold text-ink-600',
        inGroup ? 'bg-brand-50' : 'bg-subtle',
        inGroup && first && 'border-l',
      )}
    >
      {name}
    </th>
  );
}

const MatrixTableRow = React.memo(function MatrixTableRow({
  matrix,
  columns,
  row,
  chosen,
  changed,
  canCopy,
  error,
  onToggle,
  onCopy,
}: RowProps) {
  const set = new Set(chosen);
  const conflictGroups = new Set(
    checkRow(matrix, new Map([[row.enrollmentId, chosen]]), row.enrollmentId).conflicts.length > 0
      ? matrix.groups
          .filter((group) => group.subjectIds.filter((id) => set.has(id)).length > 1)
          .map((group) => group.id)
      : [],
  );
  const name = fullName(row);
  return (
    <tr className="group/row">
      {/* A plain cell, not a row header: each checkbox already names the student, and a header
          would make screen readers repeat the row's messages and button at every cell. */}
      <td
        className={cn(
          'sticky left-0 z-10 border-r border-b border-line bg-paper px-4 py-2 text-left align-top group-hover/row:bg-subtle',
          changed && 'shadow-[inset_3px_0_0_var(--brand-600)]',
        )}
      >
        <span className="block font-semibold text-ink-900">{listName(row)}</span>
        <span className="block text-ink-600">
          {row.admissionNumber}
          {row.departmentName ? `, ${row.departmentName}` : ''}
        </span>
        <RowMessages matrix={matrix} row={row} chosen={chosen} error={error} />
        <CopyButton row={row} canCopy={canCopy} onCopy={onCopy} />
      </td>
      {columns.flatMap((column) => {
        const subjects = column.kind === 'group' ? column.subjects : [column.subject];
        return subjects.map((subject, index) => {
          const groupId = column.kind === 'group' ? column.group.id : null;
          return (
            <td
              key={subject.subjectId}
              className={cn(
                'border-b border-line text-center align-middle group-hover/row:bg-subtle',
                groupId && 'bg-brand-50/40',
                groupId && index === 0 && 'border-l',
                groupId &&
                  conflictGroups.has(groupId) &&
                  set.has(subject.subjectId) &&
                  'bg-danger-50',
              )}
            >
              <span className="inline-flex size-11 items-center justify-center">
                <Checkbox
                  checked={set.has(subject.subjectId)}
                  onCheckedChange={(checked) =>
                    onToggle(row.enrollmentId, subject.subjectId, checked === true)
                  }
                  aria-label={`${subject.name} for ${name}`}
                />
              </span>
            </td>
          );
        });
      })}
    </tr>
  );
});

const StudentCard = React.memo(function StudentCard({
  matrix,
  columns,
  row,
  chosen,
  changed,
  canCopy,
  error,
  onToggle,
  onCopy,
}: RowProps) {
  const set = new Set(chosen);
  const name = fullName(row);
  const box = (subjectId: string, label: string) => {
    const id = `m-${row.enrollmentId}-${subjectId}`;
    return (
      <label key={subjectId} htmlFor={id} className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={id}
          checked={set.has(subjectId)}
          onCheckedChange={(checked) => onToggle(row.enrollmentId, subjectId, checked === true)}
        />
        <span className="text-body text-ink-900">{label}</span>
      </label>
    );
  };
  return (
    <Card
      className={cn('grid gap-2 p-4', changed && 'shadow-[inset_3px_0_0_var(--brand-600)]')}
      aria-label={name}
    >
      <div>
        <p className="font-semibold text-ink-900">{listName(row)}</p>
        <p className="text-small text-ink-600">
          {row.admissionNumber}
          {row.departmentName ? `, ${row.departmentName}` : ''}
        </p>
      </div>
      <RowMessages matrix={matrix} row={row} chosen={chosen} error={error} />
      <div className="grid">
        {columns.map((column) =>
          column.kind === 'subject' ? (
            box(column.subject.subjectId, column.subject.name)
          ) : (
            <fieldset
              key={column.group.id}
              className="my-1 rounded-md border-t-[3px] border-t-brand-600 bg-brand-50 px-3 pt-1 pb-1"
            >
              <legend className="sr-only">{column.group.name}, choose one</legend>
              <p aria-hidden="true" className="pt-1 text-small font-semibold text-brand-800">
                {column.group.name} (choose one)
              </p>
              {column.subjects.map((subject) => box(subject.subjectId, subject.name))}
            </fieldset>
          ),
        )}
      </div>
      <CopyButton row={row} canCopy={canCopy} onCopy={onCopy} />
    </Card>
  );
});
