import type { Announcement, AnnouncementPreview } from '@asafa/shared';

export const MESSAGE = 'As-Safa Academy: School resumes on Monday 5 Jan 2027 at 7:30am.';

export function announcementPreview(
  overrides: Partial<AnnouncementPreview> = {},
): AnnouncementPreview {
  return {
    gsmSafeMessage: MESSAGE,
    characters: MESSAGE.length,
    encoding: 'GSM7',
    segments: 1,
    recipients: 120,
    estimatedUnits: 120,
    replacedCharacters: [],
    ...overrides,
  };
}

export function announcement(overrides: Partial<Announcement> = {}): Announcement {
  return {
    id: '66666666-6666-4666-8666-666666666666',
    message: MESSAGE,
    audience: { type: 'ALL' },
    segments: 1,
    recipientCount: 120,
    createdAt: '2026-12-04T09:00:00.000Z',
    createdBy: { id: '77777777-7777-4777-8777-777777777777', name: 'Mrs Adebayo' },
    status: 'DONE',
    sms: {
      pending: 0,
      queued: 0,
      sent: 118,
      delivered: 0,
      failed: 2,
      undeliverable: 0,
      total: 120,
    },
    ...overrides,
  };
}
