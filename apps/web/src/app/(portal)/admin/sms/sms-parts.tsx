'use client';

import type { SmsLogItem, SmsRetryFailedResponse, SmsKind } from '@asafa/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RotateCw } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { SMS_STATUS_HELP } from '@/lib/sms';

/** Every query that shows SMS rows or counts; refreshed after a retry. */
export const SMS_QUERY_ROOT = 'sms';

/** The student's results page, where an Admin resends the link after correcting the phone. */
export function studentResultsHref(item: SmsLogItem): string | null {
  if (!item.enrollmentId || !item.classId || !item.termId) return null;
  return `/admin/results/${item.classId}/students/${item.enrollmentId}?termId=${item.termId}`;
}

/** The badge, plus what went wrong and what to do for a failed or refused text. */
export function SmsStatusCell({ item }: { item: SmsLogItem }) {
  const problem = item.status === 'FAILED' || item.status === 'UNDELIVERABLE';
  return (
    <span className="grid justify-items-start gap-1">
      <StatusBadge status={item.status} />
      {problem ? (
        <span className="text-small text-ink-600">
          {SMS_STATUS_HELP[item.status]}
          {item.lastError ? (
            <span className="block text-ink-400">Network said: {item.lastError}</span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Retry for a FAILED text; for a refused results text, the way to resend it. Announcement texts
 * are retried by the Super Admin only (Q11), so Admins get no button for them.
 */
export function SmsRowAction({
  item,
  canSendAnnouncements = false,
}: {
  item: SmsLogItem;
  canSendAnnouncements?: boolean;
}) {
  const queryClient = useQueryClient();
  const retry = useMutation({
    mutationFn: () => apiClient.post<SmsLogItem>(`/sms-logs/${item.id}/retry`),
    onSuccess: () => {
      toast.success('Text queued to send again.');
      void queryClient.invalidateQueries({ queryKey: [SMS_QUERY_ROOT] });
    },
    onError: (error) => toast.error(friendlyMessage(error)),
  });

  if (item.status === 'FAILED' && (item.kind === 'RESULTS_LINK' || canSendAnnouncements)) {
    return (
      <Button
        variant="secondary"
        size="sm"
        loading={retry.isPending}
        onClick={() => retry.mutate()}
        aria-label={`Retry text to ${item.studentName ?? item.phone}`}
      >
        <RotateCw aria-hidden="true" />
        Retry
      </Button>
    );
  }
  const href = item.status === 'UNDELIVERABLE' ? studentResultsHref(item) : null;
  if (href) {
    return (
      <Link href={href} className="text-small font-semibold text-brand-600 hover:underline">
        Resend results link
      </Link>
    );
  }
  return null;
}

/** "Retry 3 failed texts" for one publication or announcement, confirmed with the cost. */
export function RetryFailedButton({
  kind,
  sourceId,
  failed,
  onDone,
}: {
  kind: SmsKind;
  sourceId: string;
  failed: number;
  /** After the texts are queued, e.g. to refresh server-loaded counts. */
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const texts = `${failed} failed ${failed === 1 ? 'text' : 'texts'}`;
  if (failed === 0) return null;
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <RotateCw aria-hidden="true" />
        Retry {texts}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Retry ${texts}?`}
        description={`They are queued to send again, about ${failed} SMS ${failed === 1 ? 'unit' : 'units'} or more for long texts. Texts the network refused are not retried.`}
        confirmLabel={`Retry ${texts}`}
        onConfirm={async () => {
          const result = await apiClient.post<SmsRetryFailedResponse>('/sms-logs/retry-failed', {
            kind,
            sourceId,
          });
          toast.success(
            `${result.requeued} ${result.requeued === 1 ? 'text' : 'texts'} queued to send again.`,
          );
          setOpen(false);
          void queryClient.invalidateQueries({ queryKey: [SMS_QUERY_ROOT] });
          onDone?.();
        }}
      />
    </>
  );
}
