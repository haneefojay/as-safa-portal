'use client';

import { DEFAULT_PAGE_SIZE, type ImportBatch, type Paginated } from '@asafa/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { FileSpreadsheet } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { IMPORT_TYPE_LABEL, newImportHref } from '@/lib/imports';
import { useListParams } from '@/lib/use-list-params';
import { ImportStatusBadge } from './import-status-badge';

const NO_FILTERS = [] as const;

const columns: ColumnDef<ImportBatch, unknown>[] = [
  {
    id: 'file',
    header: 'File',
    meta: { primary: true },
    cell: ({ row }) => <span className="break-all">{row.original.fileName}</span>,
  },
  {
    id: 'type',
    header: 'Type',
    cell: ({ row }) => IMPORT_TYPE_LABEL[row.original.type],
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => <ImportStatusBadge status={row.original.status} />,
  },
  {
    id: 'rows',
    header: 'Rows',
    meta: { align: 'right' },
    cell: ({ row }) => row.original.summary.total.toLocaleString('en-NG'),
  },
  {
    id: 'uploaded',
    header: 'Uploaded',
    cell: ({ row }) => (
      <span className="text-ink-600">
        {formatDateTime(row.original.createdAt)}, {row.original.createdBy.displayName}
      </span>
    ),
  },
];

export function ImportsHistory() {
  const { page, update } = useListParams(NO_FILTERS);
  const query = useQuery({
    queryKey: ['imports', page],
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<ImportBatch>>('/imports', {
        signal,
        query: { page, pageSize: DEFAULT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <DataTable
      label="Recent imports"
      columns={columns}
      data={query.data?.items ?? []}
      getRowId={(row) => row.id}
      getRowHref={(row) => `/admin/imports/${row.id}`}
      loading={query.isPending}
      error={
        query.isError ? (
          <ErrorState
            title="Could not load imports."
            description={friendlyMessage(query.error)}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        ) : null
      }
      empty={
        <EmptyState
          icon={<FileSpreadsheet />}
          title="No imports yet."
          description="Download the template, fill in one row per student, and upload it here. You review every row before anything is saved."
          action={
            <Button asChild variant="secondary">
              <Link href={newImportHref('STUDENTS')}>Import students</Link>
            </Button>
          }
        />
      }
      pagination={
        query.data
          ? {
              page: query.data.page,
              pageSize: query.data.pageSize,
              total: query.data.total,
              noun: 'imports',
            }
          : undefined
      }
      onPageChange={(next) => update({ page: next })}
    />
  );
}
