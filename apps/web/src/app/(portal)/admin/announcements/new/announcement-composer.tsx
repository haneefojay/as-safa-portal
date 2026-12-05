'use client';

import {
  type Announcement,
  ANNOUNCEMENT_MAX_CHARACTERS,
  ANNOUNCEMENT_MAX_SEGMENTS,
  type AnnouncementPreview,
  type AnnouncementPreviewRequest,
  type AnnouncementSendRequest,
  announcementSendRequestSchema,
} from '@asafa/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Notice } from '@/components/notice';
import { SmsCostPreview } from '@/components/sms-cost-preview';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardLabel,
} from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, isApiError } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { newIdempotencyKey } from '@/lib/idempotency';
import {
  AnnouncementProgress,
  ANNOUNCEMENTS_QUERY_ROOT,
  announcementLogHref,
  useAnnouncement,
} from '../announcement-parts';

const AUDIENCE = { type: 'ALL' } as const;
const DEBOUNCE_MS = 600;

/** Same rules the API applies: not empty, at most 640 characters and 4 SMS units. */
const messageRule = announcementSendRequestSchema.shape.message;

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const preview = (message: string, signal?: AbortSignal) =>
  apiClient.post<AnnouncementPreview>(
    '/announcements/preview',
    { message, audience: AUDIENCE } satisfies AnnouncementPreviewRequest,
    { signal },
  );

/** What the Admin confirms: the API's preview at the moment they pressed Review. */
type Review = { preview: AnnouncementPreview; key: string; repeat: boolean };

/**
 * FE-6.3 composer. The cost is counted in the browser as the Admin types (the shared
 * `countSegments`); the number of parents comes from the API's preview, a moment after typing
 * stops. "Review" asks the API again and the dialog shows exactly what will be sent.
 */
export function AnnouncementComposer() {
  const queryClient = useQueryClient();
  const [message, setMessage] = React.useState('');
  const [showError, setShowError] = React.useState(false);
  const [review, setReview] = React.useState<Review | null>(null);
  const [reviewing, setReviewing] = React.useState(false);
  const [reviewError, setReviewError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState<Announcement | null>(null);

  const trimmed = message.trim();
  const parsed = messageRule.safeParse(message);
  const error = parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Check the message.');
  const debounced = useDebounced(trimmed, DEBOUNCE_MS);

  const recipients = useQuery({
    queryKey: [ANNOUNCEMENTS_QUERY_ROOT, 'preview', debounced],
    queryFn: ({ signal }) => preview(debounced, signal),
    enabled: debounced.length > 0 && debounced.length <= ANNOUNCEMENT_MAX_CHARACTERS,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  async function openReview(event: React.FormEvent) {
    event.preventDefault();
    if (error) {
      setShowError(true);
      return;
    }
    setReviewing(true);
    setReviewError(null);
    try {
      setReview({ preview: await preview(trimmed), key: newIdempotencyKey(), repeat: false });
    } catch (caught) {
      setReviewError(friendlyMessage(caught));
    } finally {
      setReviewing(false);
    }
  }

  async function send() {
    if (!review) return;
    const body: AnnouncementSendRequest = {
      message: trimmed,
      audience: AUDIENCE,
      confirmRecipients: review.preview.recipients,
      allowRepeat: review.repeat,
    };
    try {
      const announcement = await apiClient.post<Announcement>('/announcements', body, {
        headers: { 'Idempotency-Key': review.key },
      });
      setReview(null);
      setSent(announcement);
      void queryClient.invalidateQueries({ queryKey: [ANNOUNCEMENTS_QUERY_ROOT] });
    } catch (caught) {
      // A refused send claimed nothing, so the same key is safe for the next try.
      if (isApiError(caught) && caught.code === 'RECIPIENTS_CHANGED') {
        const fresh = await preview(trimmed).catch(() => null);
        if (fresh) setReview((current) => current && { ...current, preview: fresh });
      }
      if (isApiError(caught) && caught.code === 'DUPLICATE_ANNOUNCEMENT') {
        setReview((current) => current && { ...current, repeat: true });
      }
      throw caught; // The dialog shows the reason and stays open.
    }
  }

  if (sent) {
    return (
      <Sent
        initial={sent}
        onAnother={() => {
          setSent(null);
          setMessage('');
          setShowError(false);
        }}
      />
    );
  }

  const units = review ? review.preview.estimatedUnits : 0;
  const parents = review?.preview.recipients ?? 0;

  return (
    <>
      <Card>
        <form onSubmit={(event) => void openReview(event)} noValidate>
          <CardHeader>
            <div>
              <CardLabel>Message</CardLabel>
              <CardDescription>
                Up to {ANNOUNCEMENT_MAX_CHARACTERS} characters and {ANNOUNCEMENT_MAX_SEGMENTS} SMS
                units. Start with the school’s name so parents know who it is from.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            <label htmlFor="announcement-message" className="sr-only">
              Message
            </label>
            <Textarea
              id="announcement-message"
              rows={5}
              maxLength={ANNOUNCEMENT_MAX_CHARACTERS}
              value={message}
              placeholder="As-Safa Academy: School resumes on Monday 5 Jan 2027 at 7:30am."
              aria-invalid={showError && error ? true : undefined}
              aria-describedby={showError && error ? 'announcement-error' : undefined}
              onChange={(event) => setMessage(event.target.value)}
            />
            {showError && error ? (
              <p id="announcement-error" className="text-small font-semibold text-danger-600">
                {error}
              </p>
            ) : null}
            <SmsCostPreview
              text={trimmed}
              recipients={trimmed && recipients.data ? recipients.data.recipients : null}
              className="rounded-md bg-subtle p-3"
            />
            {recipients.isError ? (
              <p className="text-small text-ink-600">
                Could not count the parents just now. Review will try again.
              </p>
            ) : null}
            {reviewError ? (
              <p role="alert" className="text-small font-semibold text-danger-600">
                {reviewError}
              </p>
            ) : null}
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" loading={reviewing}>
              Review
            </Button>
          </CardFooter>
        </form>
      </Card>

      <ConfirmDialog
        open={review !== null}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
        title={`Send this announcement to ${parents} ${parents === 1 ? 'parent' : 'parents'}?`}
        description={
          review ? (
            <span className="grid gap-3">
              <span className="block rounded-md border border-line bg-subtle p-3 wrap-anywhere whitespace-pre-wrap text-ink-900">
                {review.preview.gsmSafeMessage}
              </span>
              <span className="block">
                {parents} {parents === 1 ? 'text' : 'texts'} of {review.preview.segments} SMS{' '}
                {review.preview.segments === 1 ? 'unit' : 'units'} each: about {units}{' '}
                {units === 1 ? 'unit' : 'units'} in all.
                {review.repeat
                  ? ' The same message went out in the last few minutes; send it again only if you mean to.'
                  : ''}
              </span>
            </span>
          ) : null
        }
        acknowledgement={`I understand this will send ${units} SMS ${units === 1 ? 'unit' : 'units'} and uses the school’s credit`}
        confirmLabel={review?.repeat ? 'Send it again' : 'Send announcement'}
        onConfirm={send}
      />
    </>
  );
}

/** After sending: progress while the texts go out, then the final counts. */
function Sent({ initial, onAnother }: { initial: Announcement; onAnother: () => void }) {
  const announcement = useAnnouncement(initial);
  return (
    <Card>
      <CardHeader>
        <div>
          <CardLabel>
            Announcement sent to {announcement.recipientCount}{' '}
            {announcement.recipientCount === 1 ? 'parent' : 'parents'}
          </CardLabel>
          <CardDescription>
            Texts go out a few each second. You can leave this page; they keep sending.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="rounded-md bg-subtle p-3 wrap-anywhere whitespace-pre-wrap text-ink-900">
          {announcement.message}
        </p>
        <AnnouncementProgress announcement={announcement} />
        {announcement.status === 'DONE' && announcement.sms.failed > 0 ? (
          <Notice
            tone="warning"
            title={`${announcement.sms.failed} ${announcement.sms.failed === 1 ? 'text' : 'texts'} failed`}
          >
            Retry them from the SMS log.
          </Notice>
        ) : null}
      </CardContent>
      <CardFooter className="flex-wrap justify-end gap-2">
        <Button asChild variant="secondary">
          <Link href={announcementLogHref(announcement.id)}>Open in the SMS log</Link>
        </Button>
        <Button variant="secondary" onClick={onAnother}>
          <Send aria-hidden="true" />
          Write another
        </Button>
        <Button asChild>
          <Link href="/admin/announcements">All announcements</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
