import {
  announcementPreviewRequestSchema,
  announcementSendRequestSchema,
} from './announcements.js';

const send = (message: string) =>
  announcementSendRequestSchema.safeParse({
    message,
    audience: { type: 'ALL' },
    confirmRecipients: 10,
  });

describe('announcement message rules (BE-6.4)', () => {
  it('rejects an empty or whitespace-only message', () => {
    expect(send('').success).toBe(false);
    expect(send('   \n ').success).toBe(false);
  });

  it('trims, and defaults allowRepeat to false', () => {
    const parsed = send('  School resumes on Monday.  ');
    expect(parsed.success && parsed.data).toMatchObject({
      message: 'School resumes on Monday.',
      allowRepeat: false,
    });
  });

  it('allows up to 4 GSM units (612 characters), not 5', () => {
    expect(send('a'.repeat(612)).success).toBe(true);
    expect(send('a'.repeat(613)).success).toBe(false);
  });

  it('counts the text after GSM cleaning: curly quotes do not make it UCS-2', () => {
    expect(send(`${'a'.repeat(600)}“ok”`).success).toBe(true);
  });

  it('rejects more than 640 characters, and a UCS-2 text over 4 units', () => {
    expect(send('a'.repeat(641)).success).toBe(false);
    expect(send(`\u{1F600}${'a'.repeat(300)}`).success).toBe(false);
  });

  it('the preview accepts any text up to 640 characters, so the form can show the units', () => {
    const parsed = announcementPreviewRequestSchema.safeParse({
      message: `\u{1F600}${'a'.repeat(600)}`,
      audience: { type: 'ALL' },
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts only the ALL audience for now (Q25)', () => {
    const parsed = announcementSendRequestSchema.safeParse({
      message: 'Hello',
      audience: { type: 'CLASSES', classIds: [] },
      confirmRecipients: 1,
    });
    expect(parsed.success).toBe(false);
  });
});
