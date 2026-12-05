'use client';

import { type Announcement, type AnnouncementList, DEFAULT_PAGE_SIZE } from '@asafa/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Pagination } from '@/components/pagination';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { apiClient } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { useListParams } from '@/lib/use-list-params';
import {
  AnnouncementProgress,
  ANNOUNCEMENTS_QUERY_ROOT,
  useAnnouncement,
} from './announcement-parts';

const NO_FILTERS = [] as const;

/**
 * FE-6.3 history: each announcement with its date, sender, parents and text counts. A list, not
 * a table: the message is the content and reads better full width on a phone.
 */
export function AnnouncementHistory({ canSend }: { canSend: boolean }) {
  const { page, update } = useListParams(NO_FILTERS);
  const query = useQuery({
    queryKey: [ANNOUNCEMENTS_QUERY_ROOT, 'list', page],
    queryFn: ({ signal }) =>
      apiClient.get<AnnouncementList>('/announcements', {
        signal,
        query: { page, pageSize: DEFAULT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });

  if (query.isPending) {
    return (
      <div className="grid gap-3" aria-label="Loading announcements">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Could not load the announcements."
        description={friendlyMessage(query.error)}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (query.data.items.length === 0) {
    return (
      <EmptyState
        icon={<Megaphone />}
        title="No announcements sent yet."
        description={
          canSend
            ? 'Send one text to every parent: a holiday, a resumption date, a meeting.'
            : 'Announcements the Super Admin sends to parents appear here.'
        }
        action={
          canSend ? (
            <Button asChild>
              <Link href="/admin/announcements/new">New announcement</Link>
            </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <div className="grid gap-3">
      <ul className="grid gap-3" aria-label="Announcements">
        {query.data.items.map((item) => (
          <li key={item.id}>
            <AnnouncementItem initial={item} />
          </li>
        ))}
      </ul>
      <Pagination
        page={query.data.page}
        pageSize={query.data.pageSize}
        total={query.data.total}
        noun="announcements"
        onPageChange={(next) => update({ page: next })}
      />
    </div>
  );
}

function AnnouncementItem({ initial }: { initial: Announcement }) {
  // Polls on its own while still sending, so the counts move without reloading the page.
  const announcement = useAnnouncement(initial);
  return (
    <article className="grid gap-3 rounded-lg border border-line bg-paper p-4">
      <p className="wrap-anywhere whitespace-pre-wrap text-ink-900">{announcement.message}</p>
      <p className="text-small text-ink-600">
        <time dateTime={announcement.createdAt} className="tabular-nums">
          {formatDateTime(announcement.createdAt)}
        </time>
        {', by '}
        {announcement.createdBy.name}. {announcement.recipientCount}{' '}
        {announcement.recipientCount === 1 ? 'parent' : 'parents'}, {announcement.segments} SMS{' '}
        {announcement.segments === 1 ? 'unit' : 'units'} each.
      </p>
      <AnnouncementProgress announcement={announcement} />
    </article>
  );
}
