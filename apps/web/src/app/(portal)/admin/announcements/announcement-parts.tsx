'use client';

import type { Announcement } from '@asafa/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';
import { smsCountsLine } from '@/lib/sms';

/** Every query that shows announcements; invalidated after a send. */
export const ANNOUNCEMENTS_QUERY_ROOT = 'announcements';

export const announcementLogHref = (id: string) =>
  `/admin/sms?kind=ANNOUNCEMENT&sourceId=${encodeURIComponent(id)}`;

/** One announcement, polled every 3 seconds while its texts are still going out. */
export function useAnnouncement(initial: Announcement) {
  return useQuery({
    queryKey: [ANNOUNCEMENTS_QUERY_ROOT, 'one', initial.id],
    queryFn: ({ signal }) =>
      apiClient.get<Announcement>(`/announcements/${initial.id}`, { signal }),
    initialData: initial,
    staleTime: 3000,
    refetchInterval: (q) => (q.state.data?.status === 'SENDING' ? 3000 : false),
  }).data;
}

/**
 * "Sending: 80 sent, 40 waiting" while texts go out, then the final counts, with a link to the
 * texts in the SMS log.
 */
export function AnnouncementProgress({ announcement }: { announcement: Announcement }) {
  const line = smsCountsLine(announcement.sms) ?? 'No texts yet';
  const done = announcement.sms.total - announcement.sms.pending - announcement.sms.queued;
  const sending = announcement.status === 'SENDING';
  return (
    <div className="grid gap-2">
      {sending ? (
        <div
          role="progressbar"
          aria-label="Texts handed to the network"
          aria-valuemin={0}
          aria-valuemax={announcement.sms.total}
          aria-valuenow={done}
          className="h-2 overflow-hidden rounded-full bg-subtle"
        >
          <div
            className="h-full rounded-full bg-brand-600 transition-[width] duration-300"
            style={{
              width: `${announcement.sms.total ? (done / announcement.sms.total) * 100 : 0}%`,
            }}
          />
        </div>
      ) : null}
      <p className="text-small text-ink-600" aria-live="polite">
        <span className="font-semibold text-ink-900">{sending ? 'Sending: ' : 'Texts: '}</span>
        {line}.{' '}
        <Link
          href={announcementLogHref(announcement.id)}
          className="font-semibold whitespace-nowrap text-brand-600 hover:underline"
        >
          See texts
        </Link>
      </p>
    </div>
  );
}
