'use client';

import {
  type RolloverPreview,
  type RolloverResult,
  type SchoolClass,
  type SessionSummary,
} from '@asafa/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Facts } from '@/components/facts';
import { Notice } from '@/components/notice';
import { SessionPicker } from '@/components/session-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { newIdempotencyKey } from '@/lib/idempotency';
import { useListParams } from '@/lib/use-list-params';
import { NextSteps } from './next-steps';
import { applySummary, missingByClass, placedCount } from './rollover';

type RolloverScreenProps = {
  preview: RolloverPreview;
  /** Sessions starting after the source, nearest first. */
  targets: SessionSummary[];
  /** Every class (for links by name and the next steps). */
  classes: SchoolClass[];
  /** `POST /sessions/:from/rollover`; defaults to the real call. */
  apply?: (toSessionId: string, idempotencyKey: string) => Promise<RolloverResult>;
};

/**
 * FE-7.2: what the rollover will do, what blocks it, then Apply behind a typed confirmation.
 * After a run (or when a past run already applied everything) it shows the next steps.
 */
export function RolloverScreen({ preview, targets, classes, apply }: RolloverScreenProps) {
  const router = useRouter();
  const { update } = useListParams(['sessionId', 'toSessionId'] as const);
  const [result, setResult] = React.useState<RolloverResult | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const key = React.useRef(newIdempotencyKey());

  const classIdByName = React.useMemo(() => new Map(classes.map((c) => [c.name, c.id])), [classes]);
  const activeClasses = classes.filter((c) => c.isActive);
  const done =
    result !== null ||
    (preview.total > 0 && preview.alreadyApplied === preview.total && preview.missing.length === 0);

  async function run() {
    const call =
      apply ??
      ((toSessionId: string, idempotencyKey: string) =>
        apiClient.post<RolloverResult>(
          `/sessions/${preview.fromSessionId}/rollover`,
          { toSessionId },
          { headers: { 'Idempotency-Key': idempotencyKey } },
        ));
    const outcome = await call(preview.toSessionId, key.current);
    key.current = newIdempotencyKey();
    setResult(outcome);
    setConfirming(false);
    toast.success(
      `Rollover applied: ${outcome.applied} ${outcome.applied === 1 ? 'decision' : 'decisions'}.`,
    );
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      <SessionPicker
        label="Into session"
        sessions={targets}
        value={preview.toSessionId}
        onChange={(toSessionId) => update({ sessionId: preview.fromSessionId, toSessionId })}
      />

      {done ? (
        <>
          <Notice
            tone="success"
            title={`${preview.fromSessionName} has been rolled into ${preview.toSessionName}.`}
          >
            Past results and report cards stay where they were. Finish setting up the new session
            below.
          </Notice>
          {result ? <ResultCard result={result} /> : null}
          <NextSteps
            fromSessionId={preview.fromSessionId}
            fromSessionName={preview.fromSessionName}
            toSessionId={preview.toSessionId}
            toSessionName={preview.toSessionName}
            classes={activeClasses}
            needsDepartment={result?.needsDepartment ?? null}
          />
        </>
      ) : (
        <>
          <Blockers preview={preview} classIdByName={classIdByName} />
          <PreviewCard preview={preview} classes={classes} />
          <div className="grid gap-1.5 sm:justify-items-start">
            <Button
              size="lg"
              disabled={!preview.canApply}
              onClick={() => {
                setConfirming(true);
              }}
            >
              Apply rollover
            </Button>
            {preview.canApply ? null : (
              <p className="text-small text-ink-600">
                Resolve the problems above first, then come back to this page.
              </p>
            )}
          </div>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={`Roll ${preview.fromSessionName} into ${preview.toSessionName}?`}
            description={applySummary(preview)}
            typeToConfirm={preview.toSessionName}
            confirmLabel="Apply rollover"
            onConfirm={run}
          />
        </>
      )}
    </div>
  );
}

function Blockers({
  preview,
  classIdByName,
}: {
  preview: RolloverPreview;
  classIdByName: ReadonlyMap<string, string>;
}) {
  const groups = missingByClass(preview.missing, classIdByName);
  const query = `?sessionId=${encodeURIComponent(preview.fromSessionId)}`;
  return (
    <>
      {groups.length > 0 ? (
        <Notice
          tone="danger"
          title={`${preview.missing.length} ${preview.missing.length === 1 ? 'student has' : 'students have'} no decision yet.`}
        >
          <p>Record a decision for every student before the rollover.</p>
          <ul className="mt-1.5 grid gap-1">
            {groups.map((group) => (
              <li key={group.className}>
                {group.classId ? (
                  <Link
                    href={`/admin/promotion/${group.classId}${query}`}
                    className="font-semibold text-brand-600 underline-offset-2 hover:underline"
                  >
                    {group.className}
                  </Link>
                ) : (
                  <span className="font-semibold text-ink-900">{group.className}</span>
                )}
                : <span className="tabular-nums">{group.students.length}</span>{' '}
                {group.students.length === 1 ? 'student' : 'students'}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {preview.conflicts.length > 0 ? (
        <Notice
          tone="danger"
          title={`${preview.conflicts.length} ${preview.conflicts.length === 1 ? 'student is' : 'students are'} already placed differently in ${preview.toSessionName}.`}
        >
          <p>Change the decision, or move the student in {preview.toSessionName} first.</p>
          <ul className="mt-1.5 grid gap-1">
            {preview.conflicts.map((conflict) => (
              <li key={conflict.enrollmentId}>{conflict.message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </>
  );
}

function PreviewCard({ preview, classes }: { preview: RolloverPreview; classes: SchoolClass[] }) {
  const placed = placedCount(preview);
  // School order (Nursery to SS3), not alphabetical.
  const order = new Map(classes.map((c) => [c.id, c.sortOrder]));
  const rows = [...preview.nextClasses].sort(
    (a, b) => (order.get(a.classId) ?? 0) - (order.get(b.classId) ?? 0),
  );
  return (
    <Card>
      <CardHeader className="grid gap-1">
        <CardLabel>Where students go</CardLabel>
        <CardDescription>
          {preview.decided} of {preview.total} students in {preview.fromSessionName} have a
          decision. Classes below are for {preview.toSessionName}.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {preview.nextClasses.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <caption className="sr-only">Students per class in {preview.toSessionName}</caption>
              <thead className="text-small text-ink-600">
                <tr>
                  <th
                    scope="col"
                    className="border-b border-line py-2 pr-2 text-left sm:pr-4 font-semibold"
                  >
                    Class
                  </th>
                  <th
                    scope="col"
                    className="border-b border-line px-2 py-2 sm:px-4 text-right font-semibold"
                  >
                    Promoted
                  </th>
                  <th
                    scope="col"
                    className="border-b border-line px-2 py-2 sm:px-4 text-right font-semibold"
                  >
                    Repeating
                  </th>
                  <th
                    scope="col"
                    className="border-b border-line py-2 pl-2 text-right sm:pl-4 font-semibold"
                  >
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map((row) => (
                  <tr key={row.classId}>
                    <th
                      scope="row"
                      className="border-b border-line py-2 pr-2 text-left sm:pr-4 font-semibold text-ink-900"
                    >
                      {row.className}
                    </th>
                    <td className="border-b border-line px-2 py-2 sm:px-4 text-right">
                      {row.promoted}
                    </td>
                    <td className="border-b border-line px-2 py-2 sm:px-4 text-right">
                      {row.repeated}
                    </td>
                    <td className="border-b border-line py-2 pl-2 text-right sm:pl-4 font-semibold">
                      {row.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <Facts
          items={[
            [
              'Placed in a class',
              <span key="p" className="tabular-nums">
                {placed}
              </span>,
            ],
            [
              'Graduated',
              <span key="g" className="tabular-nums">
                {preview.graduated}
              </span>,
            ],
            [
              'Withdrawn (login revoked)',
              <span key="w" className="tabular-nums">
                {preview.withdrawn}
              </span>,
            ],
            ...(preview.alreadyApplied > 0
              ? ([
                  [
                    'Already applied by an earlier run',
                    <span key="a" className="tabular-nums">
                      {preview.alreadyApplied}
                    </span>,
                  ],
                ] as [string, React.ReactNode][])
              : []),
          ]}
        />
        {preview.needsDepartment > 0 ? (
          <Notice
            tone="info"
            title={`${preview.needsDepartment} ${preview.needsDepartment === 1 ? 'student moves' : 'students move'} into SS without a department.`}
          >
            Set their departments after the rollover. SS subjects are chosen again for the new
            session.
          </Notice>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ResultCard({ result }: { result: RolloverResult }) {
  return (
    <Card>
      <CardHeader>
        <CardLabel>What the rollover did</CardLabel>
      </CardHeader>
      <CardContent>
        <Facts
          items={[
            [
              'Decisions applied',
              <span key="a" className="tabular-nums">
                {result.applied}
              </span>,
            ],
            [
              'Placed in new classes',
              <span key="c" className="tabular-nums">
                {result.enrollmentsCreated}
              </span>,
            ],
            [
              'Already in their class',
              <span key="e" className="tabular-nums">
                {result.alreadyEnrolled}
              </span>,
            ],
            [
              'Graduated',
              <span key="g" className="tabular-nums">
                {result.graduated}
              </span>,
            ],
            [
              'Withdrawn',
              <span key="w" className="tabular-nums">
                {result.withdrawn}
              </span>,
            ],
            [
              'Applied earlier',
              <span key="s" className="tabular-nums">
                {result.skipped}
              </span>,
            ],
          ]}
        />
      </CardContent>
    </Card>
  );
}
