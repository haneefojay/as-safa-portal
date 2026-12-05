'use client';

import {
  CLASS_LEVELS,
  CLASS_LEVEL_LABELS,
  type PromotionSummary,
  type SessionSummary,
} from '@asafa/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, School } from 'lucide-react';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { FilterSelect } from '@/components/filter-select';
import { Notice } from '@/components/notice';
import { ProgressBar } from '@/components/progress-bar';
import { SessionPicker } from '@/components/session-picker';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { useListParams } from '@/lib/use-list-params';

type ClassRow = PromotionSummary['classes'][number];

/** Not started → In progress → Ready (every student decided) → Applied (rollover done). */
function ClassStatus({ row }: { row: ClassRow }) {
  if (row.total > 0 && row.applied === row.total) {
    return (
      <Badge tone="success">
        <Check aria-hidden="true" />
        Applied
      </Badge>
    );
  }
  if (row.decided === 0) return <StatusBadge status="NOT_STARTED" />;
  if (row.decided < row.total) return <StatusBadge status="IN_PROGRESS" />;
  return <StatusBadge status="READY" />;
}

const columns: ColumnDef<ClassRow, unknown>[] = [
  {
    id: 'class',
    header: 'Class',
    accessorKey: 'className',
    meta: { primary: true, label: 'Class' },
  },
  {
    id: 'students',
    header: 'Students',
    accessorKey: 'total',
    meta: { align: 'right', label: 'Students' },
    cell: ({ row }) => <span className="tabular-nums">{row.original.total}</span>,
  },
  {
    id: 'decided',
    header: 'Decided',
    meta: { label: 'Decided' },
    cell: ({ row }) => (
      <ProgressBar
        percent={row.original.total ? (row.original.decided / row.original.total) * 100 : 0}
        label={`Decisions recorded for ${row.original.className}`}
        valueText={`${row.original.decided} of ${row.original.total}`}
        className="min-w-32"
      />
    ),
  },
  {
    id: 'status',
    header: 'Status',
    meta: { label: 'Status' },
    cell: ({ row }) => <ClassStatus row={row.original} />,
  },
];

/** FE-7.1 class list: session picker, level filter, progress per class. */
export function PromotionOverview({
  summary,
  sessions,
  sessionId,
}: {
  summary: PromotionSummary;
  sessions: SessionSummary[];
  sessionId: string;
}) {
  const { values, update } = useListParams(['sessionId', 'level'] as const);
  const level = values.level;
  const shown = level ? summary.classes.filter((c) => c.classLevel === level) : summary.classes;
  const total = summary.classes.reduce((sum, c) => sum + c.total, 0);
  const decided = summary.classes.reduce((sum, c) => sum + c.decided, 0);
  const applied = summary.classes.reduce((sum, c) => sum + c.applied, 0);
  const left = total - decided;
  const query = `?sessionId=${encodeURIComponent(sessionId)}`;

  return (
    <div className="grid gap-4">
      {total === 0 ? null : applied === total ? (
        <Notice tone="success" title={`The rollover has been applied for ${summary.sessionName}.`}>
          Every decision has been used. The classes stay here for reference.
        </Notice>
      ) : left === 0 ? (
        <Notice tone="success" title="Every student has a decision.">
          Preview the rollover to see where each student goes.
        </Notice>
      ) : (
        <Notice
          tone="info"
          title={`${left} of ${total} ${total === 1 ? 'student has' : 'students have'} no decision yet.`}
        >
          The rollover needs a decision for every student. Open a class to record them.
        </Notice>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <FilterSelect
          label="Level"
          value={level}
          onValueChange={(next) => update({ level: next })}
          allLabel="All levels"
          options={CLASS_LEVELS.map((value) => ({ value, label: CLASS_LEVEL_LABELS[value] }))}
          className="sm:w-56"
        />
        <SessionPicker
          sessions={sessions}
          value={sessionId}
          onChange={(next) => update({ sessionId: next })}
        />
      </div>

      <DataTable
        columns={columns}
        data={shown}
        getRowId={(row) => row.classId}
        label={`Promotion for ${summary.sessionName}`}
        getRowHref={(row) => `/admin/promotion/${row.classId}${query}`}
        empty={
          <EmptyState
            icon={<School />}
            title={
              level
                ? 'No classes at this level.'
                : `No students are enrolled in ${summary.sessionName}.`
            }
            description={
              level ? 'Choose another level.' : 'Students are placed in classes under Academics.'
            }
          />
        }
      />
    </div>
  );
}
