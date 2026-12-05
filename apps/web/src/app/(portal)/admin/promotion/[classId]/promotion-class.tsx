'use client';

import {
  PROMOTION_OUTCOMES,
  PROMOTION_OUTCOME_LABELS,
  type PromotionClass as ClassData,
  type PromotionOutcome,
  type PromotionStudent,
  type SavePromotionDecisionsRequest,
  outcomeHasNextClass,
} from '@asafa/shared';
import { Check } from 'lucide-react';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SaveBar } from '@/components/save-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { friendlyMessage } from '@/lib/error-messages';
import { fullName, listName } from '@/lib/names';
import { formatAverage } from '@/lib/results';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';
import {
  type Draft,
  type DraftRow,
  buildPayload,
  changedStudents,
  draftFrom,
  isApplied,
  isRowChanged,
  markAllGraduated,
  replacedByMarkAll,
  rowErrorsFrom,
  rowProblem,
  setNextClass,
  setOutcome,
} from './promotion-draft';

export type ClassOption = { id: string; name: string };

type PromotionClassProps = {
  data: ClassData;
  /** Active classes, in school order: where a promoted or repeating student can go. */
  classes: ClassOption[];
  /** `PUT /sessions/:id/promotion`, then the class reloaded. */
  save: (payload: SavePromotionDecisionsRequest) => Promise<ClassData>;
  /** `POST /sessions/:id/promotion/mark-all`; resolves with the class as it now stands. */
  markAll: (nextClassId: string) => Promise<ClassData>;
  onDirtyChange?: (dirty: boolean) => void;
};

/**
 * FE-7.1: one class's end-of-session outcomes. The school decides each one (brief §5.9); the
 * third term average is shown for reference only, with no colour or rule attached. Edits stay on
 * screen until Save sends the changed rows in one all-or-nothing request.
 */
export function PromotionClass({
  data: initial,
  classes,
  save,
  markAll,
  onDirtyChange,
}: PromotionClassProps) {
  const [data, setData] = React.useState(initial);
  const [draft, setDraft] = React.useState<Draft>(() => draftFrom(initial));
  const [rowErrors, setRowErrors] = React.useState<ReadonlyMap<string, string>>(new Map());
  const [saving, setSaving] = React.useState(false);
  const wide = useMediaQuery('(min-width: 640px)');

  const changed = changedStudents(data, draft);
  const invalid = changed.filter(
    (s) => rowProblem(s.enrollmentId, draft.get(s.enrollmentId)) !== null,
  ).length;
  const dirty = changed.length > 0;
  React.useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const classNames = React.useMemo(
    () => new Map([...classes.map((c) => [c.id, c.name] as const), [data.classId, data.className]]),
    [classes, data.classId, data.className],
  );

  const clearError = React.useCallback((enrollmentId: string) => {
    setRowErrors((old) => {
      if (!old.has(enrollmentId)) return old;
      const next = new Map(old);
      next.delete(enrollmentId);
      return next;
    });
  }, []);
  const onOutcome = React.useCallback(
    (enrollmentId: string, outcome: PromotionOutcome) => {
      setDraft((old) => setOutcome(data, old, enrollmentId, outcome));
      clearError(enrollmentId);
    },
    [data, clearError],
  );
  const onNextClass = React.useCallback(
    (enrollmentId: string, nextClassId: string) => {
      setDraft((old) => setNextClass(old, enrollmentId, nextClassId));
      clearError(enrollmentId);
    },
    [clearError],
  );

  function replace(next: ClassData) {
    setData(next);
    setDraft(draftFrom(next));
    setRowErrors(new Map());
  }

  async function submit() {
    const payload = buildPayload(data, draft);
    setSaving(true);
    try {
      replace(await save(payload));
      const count = payload.decisions.length;
      toast.success(`Saved decisions for ${count} ${count === 1 ? 'student' : 'students'}.`);
    } catch (error) {
      const errors = rowErrorsFrom(error, payload);
      setRowErrors(errors);
      toast.error(
        errors.size > 0
          ? `Nothing was saved. Fix the ${errors.size === 1 ? 'row' : `${errors.size} rows`} marked below.`
          : friendlyMessage(error),
      );
    } finally {
      setSaving(false);
    }
  }

  const graduating = data.students.some((s) => s.suggestion.outcome === 'GRADUATED');
  const open = data.students.filter((s) => !isApplied(s)).length;

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid gap-1">
          <p className="text-body text-ink-900">
            <span className="font-semibold tabular-nums">
              {data.decided} of {data.total}
            </span>{' '}
            decided
            {data.applied > 0 ? (
              <span className="text-ink-600">
                , <span className="tabular-nums">{data.applied}</span> applied by the rollover
              </span>
            ) : null}
          </p>
          <p className="max-w-prose text-small text-ink-600">
            The third term average is shown for reference only. The school decides each outcome.
          </p>
        </div>
        {open > 0 ? (
          graduating ? (
            <Button
              variant="secondary"
              onClick={() => setDraft((old) => markAllGraduated(data, old))}
            >
              Mark all as graduated
            </Button>
          ) : (
            <MarkAllPromoted
              data={data}
              classes={classes}
              disabled={dirty}
              onConfirm={async (nextClassId) => {
                replace(await markAll(nextClassId));
                toast.success(`Marked ${open} ${open === 1 ? 'student' : 'students'} as promoted.`);
              }}
            />
          )
        ) : null}
      </div>

      {wide ? (
        <DecisionTable
          data={data}
          draft={draft}
          classes={classes}
          classNames={classNames}
          rowErrors={rowErrors}
          onOutcome={onOutcome}
          onNextClass={onNextClass}
        />
      ) : (
        <ul className="grid gap-3" aria-label={`Students in ${data.className}`}>
          {data.students.map((student) => (
            <li key={student.enrollmentId}>
              <StudentCard
                student={student}
                row={draft.get(student.enrollmentId)}
                changed={isRowChanged(student, draft)}
                classes={classes}
                classNames={classNames}
                error={rowErrors.get(student.enrollmentId)}
                onOutcome={onOutcome}
                onNextClass={onNextClass}
              />
            </li>
          ))}
        </ul>
      )}

      {dirty ? (
        <SaveBar
          status={`${changed.length} ${changed.length === 1 ? 'student' : 'students'} changed, not saved`}
          hint={
            invalid > 0
              ? `Choose a next class for ${invalid === 1 ? 'the student' : `${invalid} students`} marked below.`
              : undefined
          }
          saveLabel="Save decisions"
          saving={saving}
          disabled={invalid > 0}
          onSave={() => void submit()}
          onDiscard={() => {
            setDraft(draftFrom(data));
            setRowErrors(new Map());
          }}
        />
      ) : null}
    </div>
  );
}

function MarkAllPromoted({
  data,
  classes,
  disabled,
  onConfirm,
}: {
  data: ClassData;
  classes: ClassOption[];
  disabled: boolean;
  onConfirm: (nextClassId: string) => Promise<void>;
}) {
  const id = React.useId();
  const suggested = data.students.find((s) => s.suggestion.nextClassId)?.suggestion.nextClassId;
  const [target, setTarget] = React.useState(suggested ?? '');
  const [confirming, setConfirming] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const replaced = replacedByMarkAll(data);
  const targetName = classes.find((c) => c.id === target)?.name ?? '';
  const open = data.students.filter((s) => !isApplied(s)).length;

  async function run() {
    setPending(true);
    try {
      await onConfirm(target);
    } catch (error) {
      toast.error(friendlyMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-1.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor={id} className="text-small text-ink-600">
            Mark all as promoted to
          </Label>
          <Select value={target} onValueChange={setTarget} disabled={disabled}>
            <SelectTrigger id={id} className="sm:w-48">
              <SelectValue placeholder="Choose a class" />
            </SelectTrigger>
            <SelectContent>
              {classes
                .filter((c) => c.id !== data.classId)
                .map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="secondary"
          disabled={disabled || !target}
          loading={pending}
          onClick={() => (replaced > 0 ? setConfirming(true) : void run())}
        >
          Mark all
        </Button>
      </div>
      {disabled ? (
        <p className="text-small text-ink-600">Save or discard your changes first.</p>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Mark all ${open} students in ${data.className} as promoted to ${targetName}?`}
        description={`This replaces ${replaced} ${replaced === 1 ? 'decision' : 'decisions'} already recorded. You can change any student afterwards.`}
        confirmLabel="Mark all as promoted"
        onConfirm={async () => {
          await onConfirm(target);
          setConfirming(false);
        }}
      />
    </div>
  );
}

type RowControlsProps = {
  student: PromotionStudent;
  row: DraftRow | undefined;
  classes: ClassOption[];
  classNames: ReadonlyMap<string, string>;
  onOutcome: (enrollmentId: string, outcome: PromotionOutcome) => void;
  onNextClass: (enrollmentId: string, nextClassId: string) => void;
};

function OutcomeSelect({ student, row, onOutcome }: RowControlsProps) {
  return (
    <Select
      value={row?.outcome ?? ''}
      onValueChange={(value) => onOutcome(student.enrollmentId, value as PromotionOutcome)}
    >
      <SelectTrigger aria-label={`Outcome for ${fullName(student)}`} className="w-full">
        <SelectValue placeholder="Not decided" />
      </SelectTrigger>
      <SelectContent>
        {PROMOTION_OUTCOMES.map((outcome) => (
          <SelectItem key={outcome} value={outcome}>
            {PROMOTION_OUTCOME_LABELS[outcome]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function NextClassSelect({ student, row, classes, onNextClass }: RowControlsProps) {
  if (!row?.outcome) return <span className="text-small text-ink-400">Choose an outcome</span>;
  if (!outcomeHasNextClass(row.outcome)) {
    return <span className="text-small text-ink-600">Leaves the school</span>;
  }
  return (
    <Select
      value={row.nextClassId ?? ''}
      onValueChange={(value) => onNextClass(student.enrollmentId, value)}
    >
      <SelectTrigger aria-label={`Next class for ${fullName(student)}`} className="w-full">
        <SelectValue placeholder="Choose a class" />
      </SelectTrigger>
      <SelectContent>
        {classes.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** An applied decision, read-only: the rollover has used it. */
function AppliedDecision({
  student,
  classNames,
}: Pick<RowControlsProps, 'student' | 'classNames'>) {
  const decision = student.decision!;
  const next = decision.nextClassId
    ? (decision.nextClassName ?? classNames.get(decision.nextClassId))
    : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-body text-ink-900">
      {PROMOTION_OUTCOME_LABELS[decision.outcome]}
      {next ? <span className="text-ink-600">to {next}</span> : null}
      <Badge tone="success">
        <Check aria-hidden="true" />
        Applied
      </Badge>
    </span>
  );
}

function Average({ value }: { value: number | null }) {
  return value === null ? (
    <span className="text-ink-400">
      –<span className="sr-only">no average</span>
    </span>
  ) : (
    <span className="tabular-nums">{formatAverage(value)}</span>
  );
}

function RowMessage({
  student,
  row,
  error,
}: {
  student: PromotionStudent;
  row: DraftRow | undefined;
  error: string | undefined;
}) {
  const message = error ?? (isApplied(student) ? null : rowProblem(student.enrollmentId, row));
  return message ? <p className="text-small text-danger-600">{message}</p> : null;
}

function DecisionTable({
  data,
  draft,
  classes,
  classNames,
  rowErrors,
  onOutcome,
  onNextClass,
}: {
  data: ClassData;
  draft: Draft;
  classes: ClassOption[];
  classNames: ReadonlyMap<string, string>;
  rowErrors: ReadonlyMap<string, string>;
  onOutcome: RowControlsProps['onOutcome'];
  onNextClass: RowControlsProps['onNextClass'];
}) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-body">
          <caption className="sr-only">Outcomes for {data.className}</caption>
          <thead className="bg-subtle text-small text-ink-600">
            <tr>
              <th scope="col" className="border-b border-line px-4 py-2.5 text-left font-semibold">
                Student
              </th>
              <th
                scope="col"
                className="border-b border-line px-4 py-2.5 text-right font-semibold whitespace-nowrap"
              >
                Third term average
                <span className="block text-micro font-normal">reference only</span>
              </th>
              <th
                scope="col"
                className="w-52 border-b border-line px-4 py-2.5 text-left font-semibold"
              >
                Outcome
              </th>
              <th
                scope="col"
                className="w-52 border-b border-line px-4 py-2.5 text-left font-semibold"
              >
                Next class
              </th>
            </tr>
          </thead>
          <tbody>
            {data.students.map((student) => {
              const row = draft.get(student.enrollmentId);
              const props = { student, row, classes, classNames, onOutcome, onNextClass };
              return (
                <tr key={student.enrollmentId} className="hover:bg-subtle">
                  <td
                    className={cn(
                      'border-b border-line px-4 py-2 align-top',
                      isRowChanged(student, draft) && 'shadow-[inset_3px_0_0_var(--brand-600)]',
                    )}
                  >
                    <span className="block font-semibold text-ink-900">{listName(student)}</span>
                    <span className="block text-small text-ink-600">
                      {student.admissionNumber}
                      {student.departmentName ? `, ${student.departmentName}` : ''}
                    </span>
                    <RowMessage
                      student={student}
                      row={row}
                      error={rowErrors.get(student.enrollmentId)}
                    />
                  </td>
                  <td className="border-b border-line px-4 py-2 text-right align-middle">
                    <Average value={student.thirdTermAverage} />
                  </td>
                  {isApplied(student) ? (
                    <td colSpan={2} className="border-b border-line px-4 py-2 align-middle">
                      <AppliedDecision student={student} classNames={classNames} />
                    </td>
                  ) : (
                    <>
                      <td className="border-b border-line px-4 py-2 align-middle">
                        <OutcomeSelect {...props} />
                      </td>
                      <td className="border-b border-line px-4 py-2 align-middle">
                        <NextClassSelect {...props} />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function StudentCard({
  student,
  row,
  changed,
  classes,
  classNames,
  error,
  onOutcome,
  onNextClass,
}: RowControlsProps & { changed: boolean; error: string | undefined }) {
  const props = { student, row, classes, classNames, onOutcome, onNextClass };
  return (
    <Card
      className={cn('grid gap-3 p-4', changed && 'shadow-[inset_3px_0_0_var(--brand-600)]')}
      aria-label={fullName(student)}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-ink-900">{listName(student)}</p>
          <p className="text-small text-ink-600">
            {student.admissionNumber}
            {student.departmentName ? `, ${student.departmentName}` : ''}
          </p>
        </div>
        <p className="text-right text-small text-ink-600">
          Third term average
          <span className="block text-body text-ink-900">
            <Average value={student.thirdTermAverage} />
          </span>
        </p>
      </div>
      {isApplied(student) ? (
        <AppliedDecision student={student} classNames={classNames} />
      ) : (
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <span className="text-small font-semibold text-ink-600" aria-hidden="true">
              Outcome
            </span>
            <OutcomeSelect {...props} />
          </div>
          <div className="grid gap-1.5">
            <span className="text-small font-semibold text-ink-600" aria-hidden="true">
              Next class
            </span>
            <NextClassSelect {...props} />
          </div>
        </div>
      )}
      <RowMessage student={student} row={row} error={error} />
    </Card>
  );
}
