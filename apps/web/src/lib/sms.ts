import type { PublicationSms, SmsStatus, SmsStatusCounts } from '@asafa/shared';

/**
 * Admin wording for SMS statuses (FE-6.2). PENDING and QUEUED are one state to an Admin: the text
 * has not gone to the network yet.
 */
export const SMS_STATUS_LABELS: Record<SmsStatus, string> = {
  PENDING: 'Waiting',
  QUEUED: 'Waiting',
  SENT: 'Sent',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
  UNDELIVERABLE: 'Undeliverable',
};

/** What each status means and what to do, in one sentence (the SMS log legend and rows). */
export const SMS_STATUS_HELP: Record<SmsStatus, string> = {
  PENDING: 'Waiting to be sent. Texts go out a few each second.',
  QUEUED: 'Waiting to be sent. Texts go out a few each second.',
  SENT: 'Handed to the phone network.',
  DELIVERED: 'The phone network confirmed it reached the phone (not every network reports this).',
  FAILED: 'Could not be sent after several tries. Retry it.',
  UNDELIVERABLE:
    'The network refused the number. Correct the parent’s phone number, then resend the results link.',
};

function count(n: number, word: string): string | null {
  return n > 0 ? `${n} ${word}` : null;
}

/**
 * "40 sent, 2 waiting, 1 failed, 1 skipped (no valid phone)" for a publication's texts, or null
 * when the version texted nobody.
 */
export function publicationSmsLine(sms: PublicationSms): string | null {
  const parts = [
    count(sms.delivered, 'delivered'),
    count(sms.sent, 'sent'),
    count(sms.pending, 'waiting'),
    count(sms.failed, 'failed'),
    count(sms.undeliverable, 'undeliverable'),
    count(sms.skipped, 'skipped (no valid phone)'),
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(', ') : null;
}

/** The same line for an announcement's texts ("120 sent, 4 waiting"); nobody is ever skipped. */
export function smsCountsLine(counts: SmsStatusCounts): string | null {
  return publicationSmsLine({
    pending: counts.pending + counts.queued,
    sent: counts.sent,
    delivered: counts.delivered,
    failed: counts.failed,
    undeliverable: counts.undeliverable,
    skipped: 0,
  });
}
