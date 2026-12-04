'use client';

import { DEFAULT_PAGE_SIZE, type Paginated, type TeacherListItem } from '@asafa/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Users } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { PersonStatusBadge } from '@/components/person-status-badge';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { listName } from '@/lib/names';
import { formatMaskedPhone } from '@/lib/phone-display';
import { useListParams } from '@/lib/use-list-params';

const FILTER_KEYS = ['q', 'status'] as const;

const columns: ColumnDef<TeacherListItem, unknown>[] = [
  {
    id: 'name',
    header: 'Name',
    meta: { primary: true },
    cell: ({ row }) => listName(row.original),
  },
  { accessorKey: 'teacherNumber', header: 'Teacher ID' },
  {
    accessorKey: 'phoneMasked',
    header: 'Phone',
    cell: ({ row }) => (
      <span className="tabular-nums">{formatMaskedPhone(row.original.phoneMasked)}</span>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <PersonStatusBadge status={row.original.status} />,
  },
];

export function TeachersList() {
  const { values, page, update } = useListParams(FILTER_KEYS);
  const filtered = Boolean(values.q || values.status);

  const query = useQuery({
    queryKey: ['teachers', values, page],
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<TeacherListItem>>('/teachers', {
        signal,
        query: { ...values, page, pageSize: DEFAULT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-end">
        <SearchInput
          label="Search by name, Teacher ID or phone number"
          placeholder="Search teachers"
          value={values.q}
          onSearch={(q) => update({ q })}
        />
        <FilterSelect
          label="Status"
          allLabel="All statuses"
          value={values.status}
          onValueChange={(status) => update({ status })}
          options={[
            { value: 'ACTIVE', label: 'Active' },
            { value: 'LEFT', label: 'Left' },
          ]}
        />
      </div>

      <DataTable
        label="Teachers"
        columns={columns}
        data={query.data?.items ?? []}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/admin/teachers/${row.id}`}
        loading={query.isPending}
        error={
          query.isError ? (
            <ErrorState
              title="Could not load teachers."
              description={friendlyMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : null
        }
        empty={
          filtered ? (
            <EmptyState
              title="No teachers match this search."
              description="Check the spelling, or search by Teacher ID instead."
              action={
                <Button variant="secondary" onClick={() => update({ q: null, status: null })}>
                  Clear search and filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Users />}
              title="No teachers yet."
              description="Add teachers one at a time, or import them from a spreadsheet."
              action={
                <Button asChild variant="secondary">
                  <Link href="/admin/teachers/new">Add teacher</Link>
                </Button>
              }
            />
          )
        }
        pagination={
          query.data
            ? {
                page: query.data.page,
                pageSize: query.data.pageSize,
                total: query.data.total,
                noun: 'teachers',
              }
            : undefined
        }
        onPageChange={(next) => update({ page: next })}
      />
    </div>
  );
}
