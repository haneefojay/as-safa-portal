'use client';

import {
  CLASS_LEVELS,
  CLASS_LEVEL_LABELS,
  type ClassLevel,
  type SessionSummary,
} from '@asafa/shared';
import { useQuery } from '@tanstack/react-query';
import { LayoutGrid } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { type GridCell, buildAssignmentGrid } from '@/lib/assignment-grid';
import { activeAssignmentsQuery, classOfferingsQuery } from '@/lib/class-offerings';
import { friendlyMessage } from '@/lib/error-messages';
import { useListParams } from '@/lib/use-list-params';
import { cn } from '@/lib/utils';

const isLevel = (value: string): value is ClassLevel =>
  (CLASS_LEVELS as readonly string[]).includes(value);

/**
 * FE-2.4 overview: who teaches each subject in each class this session, with the gaps marked.
 * The Admin's check before results start.
 */
export function AssignmentsOverview({ session }: { session: SessionSummary | null }) {
  const header = (
    <PageHeader
      title="Assignments"
      description={
        session
          ? `Who teaches each subject in ${session.name}. Assign teachers on a class’s Teachers tab or a teacher’s profile.`
          : undefined
      }
    />
  );
  if (!session) {
    return (
      <>
        {header}
        <Notice
          tone="warning"
          title="There is no current session."
          action={<Link href="/admin/academics/sessions">Go to Sessions and terms</Link>}
        >
          Teachers are assigned for a session. Add one and make a term active first.
        </Notice>
      </>
    );
  }
  return (
    <>
      {header}
      <Grid sessionId={session.id} />
    </>
  );
}

function Grid({ sessionId }: { sessionId: string }) {
  const { values, update } = useListParams(['level']);
  const level = isLevel(values.level) ? values.level : null;
  const offerings = useQuery(classOfferingsQuery(sessionId));
  const assignments = useQuery(activeAssignmentsQuery(sessionId));

  const filter = (
    <FilterSelect
      label="Level"
      value={level ?? ''}
      onValueChange={(next) => update({ level: next })}
      allLabel="All levels"
      options={CLASS_LEVELS.map((value) => ({ value, label: CLASS_LEVEL_LABELS[value] }))}
      className="sm:w-56"
    />
  );

  if (offerings.isPending || assignments.isPending) {
    return (
      <div className="grid gap-4">
        {filter}
        <Card aria-busy="true" aria-label="Loading assignments" className="grid gap-3 p-4">
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-11 w-full" />
          ))}
        </Card>
      </div>
    );
  }
  if (offerings.isError || assignments.isError) {
    return (
      <ErrorState
        title="Could not load the assignments."
        description={friendlyMessage(offerings.error ?? assignments.error)}
        onRetry={() => {
          void offerings.refetch();
          void assignments.refetch();
        }}
      />
    );
  }

  const shown = offerings.data.filter((o) => level === null || o.schoolClass.level === level);
  const grid = buildAssignmentGrid(shown, assignments.data);
  const scope = level ? `${CLASS_LEVEL_LABELS[level]} ` : '';

  return (
    // One shrinkable column: the table scrolls inside its card instead of widening the page.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {filter}

      {grid.subjects.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid />}
          title={`No ${scope}class has subjects yet.`}
          description="Add each class’s subjects on its page under Academics, Classes."
          action={<Link href="/admin/academics/classes">Go to Classes</Link>}
        />
      ) : (
        <>
          {grid.gaps > 0 ? (
            <Notice
              tone="warning"
              title={`${grid.gaps} class ${grid.gaps === 1 ? 'subject has' : 'subjects have'} no teacher${scope ? ` in ${scope}classes` : ''}.`}
            >
              Nobody can enter scores for them until a teacher is assigned.
            </Notice>
          ) : (
            <Notice tone="success" title={`Every ${scope}subject has a teacher.`} />
          )}

          <Card className="overflow-hidden">
            <div className="relative max-h-[75vh] overflow-auto">
              <table className="w-max min-w-full border-separate border-spacing-0 text-small">
                <caption className="sr-only">
                  Teacher of each subject in each class. Empty cells: the class does not offer the
                  subject.
                </caption>
                <thead className="sticky top-0 z-20">
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 z-30 min-w-28 border-r border-b border-line bg-subtle px-3 py-2 text-left align-bottom font-semibold text-ink-600"
                    >
                      Class
                    </th>
                    {grid.subjects.map((subject) => (
                      <th
                        key={subject.subjectId}
                        scope="col"
                        className="h-36 w-16 min-w-16 border-b border-line bg-subtle px-1 pb-2 align-bottom font-semibold text-ink-600"
                      >
                        {/* Vertical names keep 30 subjects on one screen. */}
                        <span className="mx-auto block max-h-32 rotate-180 overflow-hidden text-left leading-tight [writing-mode:vertical-rl]">
                          {subject.name}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grid.rows.map((row) => (
                    <tr key={row.schoolClass.id}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-r border-b border-line bg-paper px-3 py-1.5 text-left font-normal"
                      >
                        <Link
                          href={`/admin/academics/classes/${row.schoolClass.id}?tab=teachers`}
                          className="block font-semibold text-brand-600 hover:underline"
                        >
                          {row.schoolClass.name}
                        </Link>
                        <span
                          className={cn(
                            'block text-micro',
                            row.gaps > 0 ? 'text-warning-600' : 'font-normal text-ink-600',
                          )}
                        >
                          {row.gaps > 0 ? `${row.gaps} without a teacher` : 'All assigned'}
                        </span>
                      </th>
                      {row.cells.map((cell, index) => (
                        <Cell key={grid.subjects[index]!.subjectId} cell={cell} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {grid.teachers.length > 0 ? (
            <section aria-labelledby="initials-key" className="grid gap-2">
              <h2 id="initials-key" className="text-small font-semibold text-ink-600">
                Teachers
              </h2>
              <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
                {grid.teachers.map((teacher) => (
                  <li key={teacher.teacherId} className="flex items-center gap-2 text-small">
                    <Initials value={teacher.initials} />
                    <Link
                      href={`/admin/teachers/${teacher.teacherId}`}
                      className="text-ink-900 hover:underline"
                    >
                      {teacher.teacherName}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function Initials({ value }: { value: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-8 items-center justify-center rounded-full bg-brand-50 text-micro text-brand-800"
    >
      {value}
    </span>
  );
}

function Cell({ cell }: { cell: GridCell }) {
  if (cell.kind === 'none') {
    return <td className="border-b border-line bg-subtle/50" />;
  }
  if (cell.kind === 'gap') {
    return (
      <td className="border-b border-line bg-warning-50 px-1 text-center text-micro leading-tight text-warning-600">
        No teacher
      </td>
    );
  }
  return (
    <td className="border-b border-line px-1 py-1.5 text-center" title={cell.teacherName}>
      <Initials value={cell.initials} />
      <span className="sr-only">{cell.teacherName}</span>
    </td>
  );
}
