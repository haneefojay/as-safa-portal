'use client';

import { type AuditLogEntry, DEFAULT_PAGE_SIZE, type Paginated } from '@asafa/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ScrollText, X } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { AuditDiff } from '@/components/audit-diff';
import { DataTable } from '@/components/data-table';
import { DatePicker } from '@/components/date-picker';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { FormControl, FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { AUDIT_ACTION_OPTIONS, auditActionLabel, auditTarget } from '@/lib/audit';
import { formatDateTime, lagosDayRange } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { useListParams } from '@/lib/use-list-params';

const FILTER_KEYS = ['action', 'from', 'to', 'actor'] as const;

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  TEACHER: 'Teacher',
  STUDENT: 'Student',
};

/** FE-1.6: the audit log with action, date range and person filters (all kept in the URL). */
export function AuditLog() {
  const { values, page, update } = useListParams(FILTER_KEYS);
  const filtered = Boolean(values.action || values.from || values.to || values.actor);
  const backwards = Boolean(values.from && values.to && values.from > values.to);

  const query = useQuery({
    queryKey: ['audit-logs', values, page],
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<AuditLogEntry>>('/audit-logs', {
        signal,
        query: {
          action: values.action || undefined,
          actorUserId: values.actor || undefined,
          ...lagosDayRange(values.from, values.to),
          page,
          pageSize: DEFAULT_PAGE_SIZE,
        },
      }),
    enabled: !backwards,
    placeholderData: keepPreviousData,
  });

  const entries = query.data?.items ?? [];
  // Every row matches the person filter, so any row names them; the URL keeps only the id.
  const actorName = values.actor
    ? (entries.find((entry) => entry.actor?.id === values.actor)?.actor?.displayName ??
      'one person')
    : null;

  const columns = React.useMemo<ColumnDef<AuditLogEntry, unknown>[]>(
    () => [
      {
        id: 'what',
        header: 'What',
        meta: { primary: true },
        cell: ({ row }) => {
          const target = auditTarget(row.original);
          // "Logged in", "Password changed": the person acted on their own account.
          const own =
            row.original.entityId !== null && row.original.entityId === row.original.actor?.id;
          return (
            <span className="grid">
              <span>{auditActionLabel(row.original.action)}</span>
              {own ? null : (
                <span className="text-small font-normal break-words text-ink-600">
                  {target.label}
                  {row.original.entityLabel ? ': ' : null}
                  {row.original.entityLabel && target.href ? (
                    <Link
                      href={target.href}
                      className="text-brand-600 underline-offset-2 hover:underline"
                    >
                      {row.original.entityLabel}
                    </Link>
                  ) : (
                    row.original.entityLabel
                  )}
                </span>
              )}
            </span>
          );
        },
      },
      {
        id: 'at',
        header: 'When',
        cell: ({ row }) => (
          <time dateTime={row.original.at} className="whitespace-nowrap tabular-nums">
            {formatDateTime(row.original.at)}
          </time>
        ),
      },
      {
        id: 'who',
        header: 'Who',
        cell: ({ row }) => {
          const actor = row.original.actor;
          if (!actor) return <span className="text-ink-600">System</span>;
          return (
            <span className="grid">
              <button
                type="button"
                className="justify-self-start text-left font-semibold text-brand-600 underline-offset-2 hover:underline focus-visible:underline"
                onClick={() => update({ actor: actor.id })}
              >
                {actor.displayName}
                <span className="sr-only">, show only their changes</span>
              </button>
              <span className="text-small text-ink-600">
                {ROLE_LABELS[actor.role] ?? actor.role}
              </span>
            </span>
          );
        },
      },
      {
        id: 'details',
        header: 'Details',
        cell: ({ row }) => <AuditDiff entry={row.original} />,
      },
    ],
    [update],
  );

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
        <FilterSelect
          label="Action"
          allLabel="All actions"
          value={values.action}
          onValueChange={(action) => update({ action })}
          options={AUDIT_ACTION_OPTIONS}
          className="sm:col-span-2 lg:col-span-1"
        />
        <FormField label="From">
          <FormControl>
            <DatePicker
              value={values.from}
              onValueChange={(iso, raw) => {
                if (iso || raw === '') update({ from: iso ?? '' });
              }}
            />
          </FormControl>
        </FormField>
        <FormField
          label="To"
          error={backwards ? 'Choose a date on or after the From date.' : undefined}
        >
          <FormControl>
            <DatePicker
              value={values.to}
              onValueChange={(iso, raw) => {
                if (iso || raw === '') update({ to: iso ?? '' });
              }}
            />
          </FormControl>
        </FormField>
      </div>

      {values.actor ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-small text-ink-600">Showing changes by</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-brand-600/30 bg-brand-50 py-1 pr-1 pl-3 text-small font-semibold text-brand-700">
            {actorName}
            <button
              type="button"
              onClick={() => update({ actor: null })}
              className="inline-flex size-8 items-center justify-center rounded-full hover:bg-brand-100"
            >
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Show everyone&rsquo;s changes</span>
            </button>
          </span>
        </div>
      ) : null}

      <DataTable
        label="Audit log"
        columns={columns}
        data={backwards ? [] : entries}
        getRowId={(row) => row.id}
        loading={!backwards && query.isPending}
        error={
          query.isError ? (
            <ErrorState
              title="Could not load the audit log."
              description={friendlyMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : null
        }
        empty={
          filtered ? (
            <EmptyState
              title="Nothing matches these filters."
              description="Try a wider date range or another action."
              action={
                <Button
                  variant="secondary"
                  onClick={() => update({ action: null, from: null, to: null, actor: null })}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<ScrollText />}
              title="Nothing recorded yet."
              description="Changes to accounts, classes and results appear here as they happen."
            />
          )
        }
        pagination={
          query.data && !backwards
            ? {
                page: query.data.page,
                pageSize: query.data.pageSize,
                total: query.data.total,
                noun: 'entries',
              }
            : undefined
        }
        onPageChange={(next) => update({ page: next })}
      />
    </div>
  );
}
