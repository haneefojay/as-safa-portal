import type { SmsLogItem } from '@asafa/shared';

export const publicationId = '44444444-4444-4444-8444-444444444444';
export const classId = '11111111-1111-4111-8111-111111111111';
export const termId = '33333333-3333-4333-8333-333333333333';

let n = 0;
/** A results text row; override what the test is about. */
export function smsRow(overrides: Partial<SmsLogItem> = {}): SmsLogItem {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    kind: 'RESULTS_LINK',
    sourceId: publicationId,
    studentName: 'Bello Aisha',
    enrollmentId: '55555555-5555-4555-8555-555555555555',
    classId,
    termId,
    phone: '+234803****567',
    message: "Aisha's First Term results are ready: https://asafa.example/r/•••",
    segments: 1,
    status: 'SENT',
    attempts: 1,
    lastError: null,
    createdAt: '2026-12-04T09:00:00.000Z',
    queuedAt: '2026-12-04T09:00:00.000Z',
    sentAt: '2026-12-04T09:00:02.000Z',
    deliveredAt: null,
    failedAt: null,
    ...overrides,
  };
}
