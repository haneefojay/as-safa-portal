'use client';

import { DEFAULT_PAGE_SIZE, type NewsList as NewsListData, type NewsListItem } from '@asafa/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Newspaper } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { formatDateTime, formatTimestampDate } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { useListParams } from '@/lib/use-list-params';

export const NEWS_QUERY_ROOT = 'news';

const FILTER_KEYS = ['status'] as const;
const STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PUBLISHED', label: 'Published' },
];

const columns: ColumnDef<NewsListItem, unknown>[] = [
  {
    id: 'title',
    header: 'Title',
    meta: { primary: true },
    cell: ({ row }) => <span className="wrap-anywhere">{row.original.title}</span>,
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    id: 'publishedAt',
    header: 'Published',
    cell: ({ row }) =>
      row.original.publishedAt ? (
        <time dateTime={row.original.publishedAt} className="whitespace-nowrap tabular-nums">
          {formatTimestampDate(row.original.publishedAt)}
        </time>
      ) : (
        <span className="text-ink-600">Not yet</span>
      ),
  },
  {
    id: 'updatedAt',
    header: 'Last changed',
    cell: ({ row }) => (
      <span className="grid">
        <time dateTime={row.original.updatedAt} className="whitespace-nowrap tabular-nums">
          {formatDateTime(row.original.updatedAt)}
        </time>
        <span className="text-small text-ink-600">by {row.original.author.name}</span>
      </span>
    ),
  },
];

/** FE-8.3 news list: most recently changed first, filtered by status (kept in the URL). */
export function NewsList() {
  const { values, page, update } = useListParams(FILTER_KEYS);
  const status = values.status === 'DRAFT' || values.status === 'PUBLISHED' ? values.status : '';
  const query = useQuery({
    queryKey: [NEWS_QUERY_ROOT, 'list', status, page],
    queryFn: ({ signal }) =>
      apiClient.get<NewsListData>('/news', {
        signal,
        query: { status, page, pageSize: DEFAULT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="grid gap-4">
      <FilterSelect
        label="Status"
        allLabel="All posts"
        value={status}
        onValueChange={(next) => update({ status: next })}
        options={STATUS_OPTIONS}
        className="sm:max-w-60"
      />
      <DataTable
        label="News posts"
        columns={columns}
        data={query.data?.items ?? []}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/admin/news/${row.id}`}
        loading={query.isPending}
        error={
          query.isError ? (
            <ErrorState
              title="Could not load the news posts."
              description={friendlyMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : null
        }
        empty={
          status ? (
            <EmptyState
              title={status === 'DRAFT' ? 'No drafts.' : 'No published posts.'}
              description="Show all posts to see the others."
              action={
                <Button variant="secondary" onClick={() => update({ status: null })}>
                  Show all posts
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Newspaper />}
              title="No news posts yet."
              description="Write about events, results days and school life. Posts appear on the website when you publish them."
              action={
                <Button asChild>
                  <Link href="/admin/news/new">New post</Link>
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
                noun: 'posts',
              }
            : undefined
        }
        onPageChange={(next) => update({ page: next })}
      />
    </div>
  );
}
