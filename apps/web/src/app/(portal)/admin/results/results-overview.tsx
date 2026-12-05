'use client';

import {
  CLASS_LEVELS,
  CLASS_LEVEL_LABELS,
  type PublishReadyResponse,
  type ResultsOverview as Overview,
  type ResultsOverviewItem,
} from '@asafa/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { School } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { FilterSelect } from '@/components/filter-select';
import { Notice } from '@/components/notice';
import { ProgressBar } from '@/components/progress-bar';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { PublishReadyDialog } from './publish-dialogs';

const columns: ColumnDef<ResultsOverviewItem, unknown>[] = [
  {
    id: 'class',
    header: 'Class',
    accessorKey: 'className',
    meta: { primary: true, label: 'Class' },
  },
  {
    id: 'students',
    header: 'Students',
    accessorKey: 'students',
    meta: { align: 'right', label: 'Students' },
    cell: ({ row }) => <span className="tabular-nums">{row.original.students}</span>,
  },
  {
    id: 'scores',
    header: 'Scores entered',
    meta: { label: 'Scores entered' },
    cell: ({ row }) => (
      <ProgressBar
        percent={row.original.scores.percent}
        label={`Scores entered for ${row.original.className}`}
        valueText={`${row.original.scores.complete} of ${row.original.scores.total}`}
        className="min-w-32"
      />
    ),
  },
  {
    id: 'comments',
    header: 'Comments',
    meta: { label: 'Comments' },
    cell: ({ row }) => (
      <ProgressBar
        percent={row.original.comments.percent}
        label={`Comments written for ${row.original.className}`}
        valueText={`${row.original.comments.complete} of ${row.original.comments.total}`}
        className="min-w-32"
      />
    ),
  },
  {
    id: 'status',
    header: 'Status',
    meta: { label: 'Status' },
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

/**
 * FE-4.3 term overview: one row per class with progress and status, a level filter, and
 * "Publish all ready classes" (Q10: the same per-class publish, in a loop on the server).
 */
export function ResultsOverview({
  overview,
  activeTermId,
}: {
  overview: Overview;
  activeTermId: string | null;
}) {
  const router = useRouter();
  const [level, setLevel] = React.useState('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [lastRun, setLastRun] = React.useState<PublishReadyResponse | null>(null);

  const termQuery = overview.term.id === activeTermId ? '' : `?termId=${overview.term.id}`;
  const shown = level ? overview.items.filter((item) => item.classLevel === level) : overview.items;
  const ready = overview.items.filter((item) => item.readyToPublish);
  const failed = lastRun?.items.filter((item) => item.outcome === 'FAILED') ?? [];

  const onDone = (result: PublishReadyResponse) => {
    setLastRun(result);
    const published = result.items.filter((item) => item.outcome === 'PUBLISHED').length;
    if (published > 0) {
      toast.success(published === 1 ? 'Published 1 class.' : `Published ${published} classes.`);
    }
    router.refresh();
  };

  return (
    <div className="grid gap-4">
      {failed.length > 0 ? (
        <Notice
          tone="danger"
          title={`${failed.length === 1 ? '1 class was' : `${failed.length} classes were`} not published`}
        >
          <ul className="grid gap-0.5">
            {failed.map((item) => (
              <li key={item.classId}>
                <span className="font-semibold text-ink-900">{item.className}:</span>{' '}
                {item.error?.message ?? 'Not published.'}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <FilterSelect
          label="Level"
          value={level}
          onValueChange={setLevel}
          allLabel="All levels"
          options={CLASS_LEVELS.map((value) => ({ value, label: CLASS_LEVEL_LABELS[value] }))}
          className="sm:w-56"
        />
        {ready.length > 0 ? (
          <Button onClick={() => setDialogOpen(true)}>
            Publish all ready classes ({ready.length})
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={shown}
        getRowId={(row) => row.classId}
        label={`Results for ${overview.term.name}, ${overview.term.sessionName}`}
        getRowHref={(row) => `/admin/results/${row.classId}${termQuery}`}
        empty={
          <EmptyState
            icon={<School />}
            title={level ? 'No classes at this level.' : 'No classes yet.'}
            description={level ? 'Choose another level.' : 'Classes are set up under Academics.'}
          />
        }
      />

      <PublishReadyDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        termId={overview.term.id}
        termName={overview.term.name}
        classes={ready.map((item) => ({
          classId: item.classId,
          className: item.className,
          students: item.students,
        }))}
        onDone={onDone}
      />
    </div>
  );
}
