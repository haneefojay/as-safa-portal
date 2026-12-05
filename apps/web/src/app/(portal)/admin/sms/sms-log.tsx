'use client';

import {
  DEFAULT_PAGE_SIZE,
  type SmsBalance,
  type SmsLogItem,
  type SmsLogList,
  type SmsStatusCounts,
  SMS_KINDS,
  SMS_STATUSES,
  type SmsKind,
} from '@asafa/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { MessageSquareText, X } from 'lucide-react';
import * as React from 'react';
import { DataTable } from '@/components/data-table';
import { DatePicker } from '@/components/date-picker';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { FormControl, FormField } from '@/components/form-field';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { formatDateTime, lagosDayRange } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { formatMaskedPhone } from '@/lib/phone-display';
import { SMS_STATUS_HELP } from '@/lib/sms';
import { useListParams } from '@/lib/use-list-params';
import { RetryFailedButton, SMS_QUERY_ROOT, SmsRowAction, SmsStatusCell } from './sms-parts';

const FILTER_KEYS = ['kind', 'status', 'from', 'to', 'sourceId'] as const;

const KIND_LABELS: Record<SmsKind, string> = {
  RESULTS_LINK: 'Results texts',
  ANNOUNCEMENT: 'Announcements',
};

const STATUS_OPTIONS = SMS_STATUSES.map((status) => ({
  value: status,
  label: {
    PENDING: 'Waiting (not queued yet)',
    QUEUED: 'Waiting',
    SENT: 'Sent',
    DELIVERED: 'Delivered',
    FAILED: 'Failed',
    UNDELIVERABLE: 'Undeliverable',
  }[status],
}));

/** The statuses an Admin needs explained; PENDING and QUEUED read as one. */
const LEGEND = ['QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'UNDELIVERABLE'] as const;

const isKind = (value: string): value is SmsKind =>
  (SMS_KINDS as readonly string[]).includes(value);

/**
 * FE-6.2 SMS log: kind, status and date filters in the URL; `sourceId` arrives from a link (a
 * class's texts, an announcement) and shows as a chip. Retry per failed row, or every failed
 * text of that publication or announcement.
 */
export function SmsLog({ canSendAnnouncements }: { canSendAnnouncements: boolean }) {
  const { values, page, update } = useListParams(FILTER_KEYS);
  const kind = isKind(values.kind) ? values.kind : undefined;
  const filtered = Boolean(
    values.kind || values.status || values.from || values.to || values.sourceId,
  );
  const backwards = Boolean(values.from && values.to && values.from > values.to);
  const source = kind && values.sourceId ? { kind, sourceId: values.sourceId } : null;

  const query = useQuery({
    queryKey: [SMS_QUERY_ROOT, 'logs', values, page],
    queryFn: ({ signal }) =>
      apiClient.get<SmsLogList>('/sms-logs', {
        signal,
        query: {
          kind,
          status: values.status || undefined,
          sourceId: values.sourceId || undefined,
          ...lagosDayRange(values.from, values.to),
          page,
          pageSize: DEFAULT_PAGE_SIZE,
        },
      }),
    enabled: !backwards,
    placeholderData: keepPreviousData,
  });

  const summary = useQuery({
    queryKey: [SMS_QUERY_ROOT, 'summary', source],
    queryFn: ({ signal }) =>
      apiClient.get<SmsStatusCounts>('/sms-logs/summary', { signal, query: source ?? {} }),
    enabled: source !== null,
  });

  const columns = React.useMemo<ColumnDef<SmsLogItem, unknown>[]>(
    () => [
      {
        id: 'text',
        header: 'Text',
        meta: { primary: true },
        cell: ({ row }) => (
          <span className="grid">
            <span>
              {row.original.kind === 'RESULTS_LINK'
                ? `Results link${row.original.studentName ? ` for ${row.original.studentName}` : ''}`
                : 'Announcement'}
            </span>
            <time
              dateTime={row.original.createdAt}
              className="text-small font-normal whitespace-nowrap text-ink-600 tabular-nums"
            >
              {formatDateTime(row.original.createdAt)}
            </time>
          </span>
        ),
      },
      {
        id: 'phone',
        header: 'Phone',
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums">
            {formatMaskedPhone(row.original.phone)}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        // The fix sits under the problem, so a phone card has no empty Action row.
        cell: ({ row }) => (
          <span className="grid justify-items-start gap-2">
            <SmsStatusCell item={row.original} />
            <SmsRowAction item={row.original} canSendAnnouncements={canSendAnnouncements} />
          </span>
        ),
      },
      {
        id: 'attempts',
        header: 'Tries',
        meta: { align: 'right', hideInCard: true },
        cell: ({ row }) => <span className="tabular-nums">{row.original.attempts}</span>,
      },
    ],
    [canSendAnnouncements],
  );

  return (
    <div className="grid gap-4">
      <Balance />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <FilterSelect
          label="Kind"
          allLabel="All texts"
          value={values.kind}
          onValueChange={(next) => update({ kind: next, sourceId: null })}
          options={SMS_KINDS.map((value) => ({ value, label: KIND_LABELS[value] }))}
        />
        <FilterSelect
          label="Status"
          allLabel="All statuses"
          value={values.status}
          onValueChange={(status) => update({ status })}
          options={STATUS_OPTIONS}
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

      {values.sourceId ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-brand-600/30 bg-brand-50 py-1 pr-1 pl-3 text-small font-semibold text-brand-700">
            {kind === 'ANNOUNCEMENT' ? 'One announcement' : 'One class’s results texts'}
            <button
              type="button"
              onClick={() => update({ sourceId: null })}
              className="inline-flex size-8 items-center justify-center rounded-full hover:bg-brand-100"
            >
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Show all texts</span>
            </button>
          </span>
          {source && summary.data && (source.kind === 'RESULTS_LINK' || canSendAnnouncements) ? (
            <RetryFailedButton
              kind={source.kind}
              sourceId={source.sourceId}
              failed={summary.data.failed}
            />
          ) : null}
        </div>
      ) : null}

      <DataTable
        label="SMS log"
        columns={columns}
        data={backwards ? [] : (query.data?.items ?? [])}
        getRowId={(row) => row.id}
        loading={!backwards && query.isPending}
        error={
          query.isError ? (
            <ErrorState
              title="Could not load the SMS log."
              description={friendlyMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : null
        }
        empty={
          filtered ? (
            <EmptyState
              title="No texts match these filters."
              description="Try a wider date range or another status."
              action={
                <Button
                  variant="secondary"
                  onClick={() =>
                    update({ kind: null, status: null, from: null, to: null, sourceId: null })
                  }
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<MessageSquareText />}
              title="No texts sent yet."
              description="Results texts appear here when a class is published with “Text parents” ticked, and announcements when they are sent."
            />
          )
        }
        pagination={
          query.data && !backwards
            ? {
                page: query.data.page,
                pageSize: query.data.pageSize,
                total: query.data.total,
                noun: 'texts',
              }
            : undefined
        }
        onPageChange={(next) => update({ page: next })}
      />

      <details className="rounded-lg border border-line bg-paper p-4 text-small">
        <summary className="cursor-pointer font-semibold text-ink-900">
          What the statuses mean
        </summary>
        <dl className="mt-3 grid gap-2">
          {LEGEND.map((status) => (
            <div key={status} className="grid gap-1 sm:grid-cols-[9rem_1fr] sm:items-start">
              <dt>
                <StatusBadge status={status} />
              </dt>
              <dd className="text-ink-600">{SMS_STATUS_HELP[status]}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

/** The provider's credit, when the provider can report it (the Fake provider cannot). */
function Balance() {
  const balance = useQuery({
    queryKey: [SMS_QUERY_ROOT, 'balance'],
    queryFn: ({ signal }) => apiClient.get<SmsBalance>('/sms/balance', { signal }),
    staleTime: 60_000,
  });
  const value = balance.data?.balance;
  if (!value) return null;
  return (
    <p className="text-small text-ink-600">
      SMS credit left:{' '}
      <span className="font-semibold text-ink-900 tabular-nums">
        {value.amount.toLocaleString('en-NG')} {value.unit}
      </span>
    </p>
  );
}
