'use client';

import {
  type CopyAssignmentsResponse,
  type SchoolClass,
  isSubjectSelectionLevel,
} from '@asafa/shared';
import Link from 'next/link';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardLabel } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { SKIP_REASON_LABELS, skippedLabel } from './rollover';

type NextStepsProps = {
  fromSessionId: string;
  fromSessionName: string;
  toSessionId: string;
  toSessionName: string;
  /** Active classes, in any order. */
  classes: SchoolClass[];
  /** From this run's result; null when the page was opened after an earlier run. */
  needsDepartment: number | null;
  /** Injected in tests; default to the real endpoints. */
  copySubjects?: (classId: string) => Promise<unknown>;
  copyAssignments?: () => Promise<CopyAssignmentsResponse>;
};

/**
 * FE-7.2 reminders after the rollover, in the order they work: class subjects before teacher
 * assignments (the copy skips subjects a class does not have yet), then SS departments and
 * subjects, then the first term. Nothing here is copied without the Admin pressing a button.
 */
export function NextSteps({
  fromSessionId,
  fromSessionName,
  toSessionId,
  toSessionName,
  classes,
  needsDepartment,
  copySubjects,
  copyAssignments,
}: NextStepsProps) {
  const ordered = [...classes].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
  const ssClasses = ordered.filter((c) => isSubjectSelectionLevel(c.level));
  const classLink = (c: SchoolClass, tab: string) =>
    `/admin/academics/classes/${c.id}?tab=${tab}&sessionId=${encodeURIComponent(toSessionId)}`;

  return (
    <Card>
      <CardHeader>
        <CardLabel>Next steps for {toSessionName}</CardLabel>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-6">
          <Step number={1} title="Copy class subjects">
            <p>
              Adds each class’s {fromSessionName} subjects to {toSessionName}. Subjects a class
              already has are kept. Do this before copying teachers.
            </p>
            <CopySubjects
              classes={ordered}
              copy={
                copySubjects ??
                ((classId) =>
                  apiClient.post(`/classes/${classId}/subjects/copy-from`, {
                    fromSessionId,
                    toSessionId,
                  }))
              }
            />
          </Step>
          <Step number={2} title="Copy teacher assignments">
            <p>
              Gives each subject and class its {fromSessionName} teacher again. Teachers who have
              left, and places that already have a teacher, are skipped.
            </p>
            <CopyAssignments
              copy={
                copyAssignments ??
                (() =>
                  apiClient.post<CopyAssignmentsResponse>(
                    `/sessions/${toSessionId}/assignments/copy-from`,
                    { fromSessionId },
                  ))
              }
            />
          </Step>
          {ssClasses.length > 0 ? (
            <>
              <Step number={3} title="Set departments in SS classes">
                <p>
                  {needsDepartment === null
                    ? 'Students who moved into SS from JSS have no department yet.'
                    : `${needsDepartment} ${needsDepartment === 1 ? 'student' : 'students'} moved into SS from JSS without a department.`}
                </p>
                <ClassLinks classes={ssClasses} href={(c) => classLink(c, 'students')} />
              </Step>
              <Step number={4} title="Choose SS subjects for the new session">
                <p>
                  SS subjects are not copied. Each class has “Copy previous session for all” as a
                  starting point.
                </p>
                <ClassLinks classes={ssClasses} href={(c) => classLink(c, 'selection')} />
              </Step>
            </>
          ) : null}
          <Step number={ssClasses.length > 0 ? 5 : 3} title="Activate First Term">
            <p>Teachers enter scores only once the new session’s first term is active.</p>
            <Button asChild variant="secondary" className="w-fit">
              <Link href="/admin/academics/sessions">Go to sessions and terms</Link>
            </Button>
          </Step>
        </ol>
      </CardContent>
    </Card>
  );
}

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[2rem_1fr] gap-x-3">
      <span
        aria-hidden="true"
        className="flex size-8 items-center justify-center rounded-full bg-brand-50 text-small font-semibold text-brand-800 tabular-nums"
      >
        {number}
      </span>
      <div className="grid gap-2 text-body text-ink-600">
        <h3 className="text-h3 text-ink-900">{title}</h3>
        {children}
      </div>
    </li>
  );
}

function ClassLinks({
  classes,
  href,
}: {
  classes: SchoolClass[];
  href: (c: SchoolClass) => string;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {classes.map((c) => (
        <li key={c.id}>
          <Button asChild variant="secondary" size="sm" className="rounded-full">
            <Link href={href(c)}>{c.name}</Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}

type ClassFailure = { classId: string; className: string; message: string };

function CopySubjects({
  classes,
  copy,
}: {
  classes: SchoolClass[];
  copy: (classId: string) => Promise<unknown>;
}) {
  const [running, setRunning] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [total, setTotal] = React.useState(0);
  const [failures, setFailures] = React.useState<ClassFailure[]>([]);
  const [finished, setFinished] = React.useState(false);

  async function run(list: SchoolClass[]) {
    setRunning(true);
    setFinished(false);
    setProgress(0);
    setTotal(list.length);
    const failed: ClassFailure[] = [];
    // One class at a time: a few dozen small requests, and a failure names its class.
    for (const [index, c] of list.entries()) {
      try {
        await copy(c.id);
      } catch (error) {
        failed.push({ classId: c.id, className: c.name, message: friendlyMessage(error) });
      }
      setProgress(index + 1);
    }
    setFailures(failed);
    setRunning(false);
    setFinished(true);
  }

  const retry = classes.filter((c) => failures.some((f) => f.classId === c.id));
  const done = total - failures.length;

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          className="w-fit"
          loading={running}
          disabled={classes.length === 0}
          onClick={() => void run(failures.length > 0 ? retry : classes)}
        >
          {failures.length > 0
            ? `Try again for ${failures.length} ${failures.length === 1 ? 'class' : 'classes'}`
            : `Copy subjects for all ${classes.length} classes`}
        </Button>
        <p aria-live="polite" className="text-small text-ink-600">
          {running
            ? `Copying ${progress} of ${total}…`
            : finished
              ? `Done for ${done} of ${total} ${total === 1 ? 'class' : 'classes'}.`
              : ''}
        </p>
      </div>
      {failures.length > 0 && !running ? (
        <ul className="grid gap-0.5 text-small text-danger-600">
          {failures.map((f) => (
            <li key={f.classId}>
              <span className="font-semibold">{f.className}:</span> {f.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function CopyAssignments({ copy }: { copy: () => Promise<CopyAssignmentsResponse> }) {
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<CopyAssignmentsResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      setResult(await copy());
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid gap-2">
      <Button variant="secondary" className="w-fit" loading={running} onClick={() => void run()}>
        Copy teacher assignments
      </Button>
      <div aria-live="polite" className="grid gap-1 text-small">
        {error ? <p className="text-danger-600">{error}</p> : null}
        {result ? (
          <>
            <p className="text-ink-900">
              Copied {result.teachingAssignmentsCopied} subject{' '}
              {result.teachingAssignmentsCopied === 1 ? 'teacher' : 'teachers'} and{' '}
              {result.classTeachersCopied} class{' '}
              {result.classTeachersCopied === 1 ? 'teacher' : 'teachers'}.
            </p>
            {result.skipped.length > 0 ? (
              <details>
                <summary className="cursor-pointer text-ink-600">
                  {result.skipped.length} skipped
                </summary>
                <ul className="mt-1 grid gap-0.5 text-ink-600">
                  {result.skipped.map((row) => (
                    <li
                      key={`${row.kind}-${row.className}-${row.subjectName ?? ''}-${row.teacherName}`}
                    >
                      <span className="text-ink-900">{skippedLabel(row)}:</span>{' '}
                      {SKIP_REASON_LABELS[row.reason]}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
