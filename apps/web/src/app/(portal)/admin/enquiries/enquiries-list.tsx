'use client';

import {
  CLASS_LEVEL_LABELS,
  DEFAULT_PAGE_SIZE,
  type Enquiry,
  type EnquiryList,
  type EnquiryStatus,
  enquiryStatusSchema,
  formatPhoneForDisplay,
} from '@asafa/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, Mail, Phone } from 'lucide-react';
import type * as React from 'react';
import { toast } from '@/components/ui/sonner';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { Pagination } from '@/components/pagination';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { apiClient } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { useListParams } from '@/lib/use-list-params';

const ENQUIRIES_QUERY_ROOT = 'enquiries';

const FILTER_KEYS = ['status'] as const;

const ENQUIRY_STATUS: Record<EnquiryStatus, { label: string }> = {
  NEW: { label: 'New' },
  CONTACTED: { label: 'Contacted' },
  CLOSED: { label: 'Closed' },
};

const STATUS_OPTIONS = enquiryStatusSchema.options.map((value) => ({
  value,
  label: ENQUIRY_STATUS[value].label,
}));

function isStatus(value: string): value is EnquiryStatus {
  return enquiryStatusSchema.safeParse(value).success;
}

/**
 * FE-8.3 enquiries: a list, not a table, because the message is the content. Each shows the
 * family's phone as a `tel:` link (Admins only; the full number is what they call) and a status.
 */
export function EnquiriesList() {
  const { values, page, update } = useListParams(FILTER_KEYS);
  const status = isStatus(values.status) ? values.status : '';
  const query = useQuery({
    queryKey: [ENQUIRIES_QUERY_ROOT, 'list', status, page],
    queryFn: ({ signal }) =>
      apiClient.get<EnquiryList>('/enquiries', {
        signal,
        query: { status, page, pageSize: DEFAULT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });

  let content: React.ReactNode;
  if (query.isPending) {
    content = (
      <div className="grid gap-3" aria-label="Loading enquiries">
        <Skeleton className="h-36" />
        <Skeleton className="h-36" />
      </div>
    );
  } else if (query.isError) {
    content = (
      <ErrorState
        title="Could not load the enquiries."
        description={friendlyMessage(query.error)}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (query.data.items.length === 0) {
    content = status ? (
      <EmptyState
        title={`No ${ENQUIRY_STATUS[status].label.toLowerCase()} enquiries.`}
        description="Show all enquiries to see the others."
        action={
          <Button variant="secondary" onClick={() => update({ status: null })}>
            Show all enquiries
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={<Inbox />}
        title="No enquiries yet."
        description="When a family sends the enquiry form on the website, it appears here."
      />
    );
  } else {
    content = (
      <div className="grid gap-3">
        <ul className="grid gap-3" aria-label="Enquiries">
          {query.data.items.map((enquiry) => (
            <li key={enquiry.id}>
              <EnquiryItem enquiry={enquiry} />
            </li>
          ))}
        </ul>
        <Pagination
          page={query.data.page}
          pageSize={query.data.pageSize}
          total={query.data.total}
          noun="enquiries"
          onPageChange={(next) => update({ page: next })}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <FilterSelect
        label="Status"
        allLabel="All enquiries"
        value={status}
        onValueChange={(next) => update({ status: next })}
        options={STATUS_OPTIONS}
        className="sm:max-w-60"
      />
      {content}
    </div>
  );
}

function EnquiryItem({ enquiry }: { enquiry: Enquiry }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (next: EnquiryStatus) =>
      apiClient.patch<Enquiry>(`/enquiries/${enquiry.id}`, { status: next }),
    onSuccess: (saved) => {
      toast.success(`Marked as ${ENQUIRY_STATUS[saved.status].label.toLowerCase()}.`);
      void queryClient.invalidateQueries({ queryKey: [ENQUIRIES_QUERY_ROOT] });
    },
    onError: (error) => toast.error(friendlyMessage(error)),
  });
  const shown = mutation.isPending ? mutation.variables : enquiry.status;
  const headingId = `enquiry-${enquiry.id}`;
  const statusId = `enquiry-status-${enquiry.id}`;

  return (
    <article
      aria-labelledby={headingId}
      className="grid gap-3 rounded-lg border border-line bg-paper p-4 sm:p-5"
    >
      <div className="grid gap-0.5">
        <h2 id={headingId} className="text-h3">
          {enquiry.parentName}
        </h2>
        <p className="text-small text-ink-600">
          <time dateTime={enquiry.createdAt} className="tabular-nums">
            {formatDateTime(enquiry.createdAt)}
          </time>
          {enquiry.childName ? `. For ${enquiry.childName}` : ''}
          {enquiry.classOfInterest ? `, ${CLASS_LEVEL_LABELS[enquiry.classOfInterest]}` : ''}
        </p>
      </div>
      <p className="wrap-anywhere whitespace-pre-wrap text-ink-900">{enquiry.message}</p>
      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-body">
          <a
            href={`tel:${enquiry.phone}`}
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-brand-600 tabular-nums hover:underline"
          >
            <Phone className="size-4" aria-hidden="true" />
            {formatPhoneForDisplay(enquiry.phone)}
          </a>
          {enquiry.email ? (
            <span className="inline-flex min-h-11 items-center gap-2 break-all text-ink-600">
              <Mail className="size-4 shrink-0" aria-hidden="true" />
              {enquiry.email}
            </span>
          ) : null}
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={statusId} className="text-small font-semibold text-ink-600">
            Status
          </label>
          <Select
            value={shown}
            onValueChange={(next) => {
              if (isStatus(next) && next !== enquiry.status) mutation.mutate(next);
            }}
            disabled={mutation.isPending}
          >
            <SelectTrigger id={statusId} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </article>
  );
}
