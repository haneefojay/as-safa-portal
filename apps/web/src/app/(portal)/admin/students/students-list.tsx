'use client';

import type { Paginated, StudentListItem } from '@asafa/shared';
import { DEFAULT_PAGE_SIZE, isSubjectSelectionLevel } from '@asafa/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { GraduationCap } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { PersonStatusBadge } from '@/components/person-status-badge';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import type { ClassOptions } from '@/lib/class-options';
import { friendlyMessage } from '@/lib/error-messages';
import { listName } from '@/lib/names';
import { formatMaskedPhone } from '@/lib/phone-display';
import { useListParams } from '@/lib/use-list-params';

const FILTER_KEYS = ['q', 'classId', 'status', 'departmentId'] as const;

const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'GRADUATED', label: 'Graduated' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
];

const columns: ColumnDef<StudentListItem, unknown>[] = [
  {
    id: 'name',
    header: 'Name',
    meta: { primary: true },
    cell: ({ row }) => listName(row.original),
  },
  { accessorKey: 'admissionNumber', header: 'Admission Number' },
  { accessorKey: 'studentNumber', header: 'Student ID' },
  {
    accessorKey: 'className',
    header: 'Class',
    cell: ({ row }) => row.original.className ?? <span className="text-ink-600">No class</span>,
  },
  {
    accessorKey: 'parentPhoneMasked',
    header: 'Parent phone',
    cell: ({ row }) => (
      <span className="tabular-nums">{formatMaskedPhone(row.original.parentPhoneMasked)}</span>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <PersonStatusBadge status={row.original.status} />,
  },
];

export function StudentsList({ options }: { options: ClassOptions }) {
  const { values, page, update } = useListParams(FILTER_KEYS);
  const filtered = Boolean(values.q || values.classId || values.status || values.departmentId);
  const ssClassIds = new Set(
    options.classes.filter((item) => isSubjectSelectionLevel(item.level)).map((item) => item.id),
  );
  const isSsClass = (classId: string) => ssClassIds.has(classId);

  const query = useQuery({
    queryKey: ['students', values, page],
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<StudentListItem>>('/students', {
        signal,
        query: { ...values, page, pageSize: DEFAULT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <SearchInput
          label="Search by name, Student ID or Admission Number"
          placeholder="Search students"
          value={values.q}
          onSearch={(q) => update({ q })}
        />
        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end [&>*]:sm:w-48">
          <FilterSelect
            label="Class"
            allLabel="All classes"
            value={values.classId}
            onValueChange={(classId) =>
              update({ classId, ...(isSsClass(classId) ? {} : { departmentId: null }) })
            }
            options={options.classes.map((item) => ({ value: item.id, label: item.name }))}
          />
          <FilterSelect
            label="Status"
            allLabel="All statuses"
            value={values.status}
            onValueChange={(status) => update({ status })}
            options={STATUS_OPTIONS}
          />
          {/* Departments only mean something in SS classes. */}
          {isSsClass(values.classId) || values.departmentId ? (
            <FilterSelect
              label="Department"
              allLabel="All departments"
              value={values.departmentId}
              onValueChange={(departmentId) => update({ departmentId })}
              options={options.departments.map((item) => ({ value: item.id, label: item.name }))}
              className="col-span-2"
            />
          ) : null}
        </div>
      </div>

      <DataTable
        label="Students"
        columns={columns}
        data={query.data?.items ?? []}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/admin/students/${row.id}`}
        loading={query.isPending}
        error={
          query.isError ? (
            <ErrorState
              title="Could not load students."
              description={friendlyMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : null
        }
        empty={
          filtered ? (
            <EmptyState
              title="No students match this search."
              description="Check the spelling, or search by Admission Number instead."
              action={
                <Button
                  variant="secondary"
                  onClick={() =>
                    update({ q: null, classId: null, status: null, departmentId: null })
                  }
                >
                  Clear search and filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<GraduationCap />}
              title="No students yet."
              description="Add students one at a time, or import them from a spreadsheet."
              action={
                <Button asChild variant="secondary">
                  <Link href="/admin/students/new">Add student</Link>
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
                noun: 'students',
              }
            : undefined
        }
        onPageChange={(next) => update({ page: next })}
      />
    </div>
  );
}
