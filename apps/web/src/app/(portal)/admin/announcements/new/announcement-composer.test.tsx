import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { announcement, announcementPreview, MESSAGE } from '../fixtures';
import { AnnouncementComposer } from './announcement-composer';

const conflict = (code: string, message: string) => new ApiError({ status: 409, code, message });

function setup(preview = announcementPreview()) {
  const previewSpy = vi.spyOn(apiClient, 'post').mockImplementation((path: string) => {
    if (path === '/announcements/preview') return Promise.resolve(preview);
    return Promise.resolve(announcement({ status: 'SENDING' }));
  });
  vi.spyOn(apiClient, 'get').mockResolvedValue(announcement());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AnnouncementComposer />
    </QueryClientProvider>,
  );
  return previewSpy;
}

const box = () => screen.getByRole('textbox', { name: 'Message' });
const sendCalls = (spy: ReturnType<typeof setup>) =>
  spy.mock.calls.filter(([path]) => path === '/announcements');

async function review(message = MESSAGE) {
  fireEvent.change(box(), { target: { value: message } });
  await userEvent.click(screen.getByRole('button', { name: 'Review' }));
  return screen.findByRole('alertdialog');
}

describe('AnnouncementComposer', () => {
  afterEach(() => vi.restoreAllMocks());

  it('counts the cost as the Admin types and the parents once typing stops', async () => {
    setup();
    fireEvent.change(box(), { target: { value: MESSAGE } });
    expect(screen.getByText('SMS units per text').nextSibling).toHaveTextContent('1');
    expect(await screen.findByText('about 120 units', {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it('will not review an empty message', async () => {
    const post = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByText('Type a message.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('shows the exact text and cost, needs the acknowledgement, then sends with a key', async () => {
    const post = setup(
      announcementPreview({ segments: 2, estimatedUnits: 240, gsmSafeMessage: `${MESSAGE} '` }),
    );
    const dialog = await review(`${MESSAGE} ’`);
    expect(within(dialog).getByText(`${MESSAGE} '`)).toBeInTheDocument();
    expect(dialog).toHaveTextContent('120 texts of 2 SMS units each: about 240 units in all.');
    const send = within(dialog).getByRole('button', { name: 'Send announcement' });
    expect(send).toBeDisabled();

    await userEvent.click(
      within(dialog).getByLabelText(
        'I understand this will send 240 SMS units and uses the school’s credit',
      ),
    );
    await userEvent.click(send);
    const [call] = sendCalls(post);
    expect(call?.[1]).toEqual({
      message: `${MESSAGE} ’`,
      audience: { type: 'ALL' },
      confirmRecipients: 120,
      allowRepeat: false,
    });
    expect(call?.[2]).toEqual({
      headers: { 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) },
    });
    expect(await screen.findByText('Announcement sent to 120 parents')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in the SMS log' })).toHaveAttribute(
      'href',
      `/admin/sms?kind=ANNOUNCEMENT&sourceId=${announcement().id}`,
    );
  });

  it('after a duplicate warning, sends again only when asked, with the same key', async () => {
    const post = setup();
    post.mockImplementation((path: string, body?: unknown) => {
      if (path === '/announcements/preview') return Promise.resolve(announcementPreview());
      return (body as { allowRepeat: boolean }).allowRepeat
        ? Promise.resolve(announcement())
        : Promise.reject(
            conflict(
              'DUPLICATE_ANNOUNCEMENT',
              'This message was sent in the last 10 minutes. Send it again only if you mean to.',
            ),
          );
    });
    const dialog = await review();
    await userEvent.click(within(dialog).getByRole('checkbox'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send announcement' }));
    expect(await within(dialog).findByText(/sent in the last 10 minutes/)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Send it again' }));
    await screen.findByText('Announcement sent to 120 parents');
    const [first, second] = sendCalls(post);
    expect((second?.[1] as { allowRepeat: boolean }).allowRepeat).toBe(true);
    expect(second?.[2]).toEqual(first?.[2]);
  });

  it('shows the new number of parents when it changed since the preview', async () => {
    const post = setup();
    let previews = 0;
    post.mockImplementation((path: string) => {
      if (path === '/announcements/preview') {
        previews += 1;
        return Promise.resolve(
          previews === 1
            ? announcementPreview()
            : announcementPreview({ recipients: 121, estimatedUnits: 121 }),
        );
      }
      return Promise.reject(
        conflict(
          'RECIPIENTS_CHANGED',
          'The number of parents changed from 120 to 121. Check the preview and send again.',
        ),
      );
    });
    // Review before the debounced count runs, so the second preview is the refresh.
    const dialog = await review();
    await userEvent.click(within(dialog).getByRole('checkbox'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send announcement' }));
    expect(await within(dialog).findByText(/changed from 120 to 121/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('alertdialog')).toHaveAccessibleName(
        'Send this announcement to 121 parents?',
      ),
    );
  });

  it('explains when no parent can be texted', async () => {
    const post = setup();
    post.mockImplementation((path: string) =>
      path === '/announcements/preview'
        ? Promise.resolve(announcementPreview())
        : Promise.reject(conflict('NO_RECIPIENTS', '')),
    );
    const dialog = await review();
    await userEvent.click(within(dialog).getByRole('checkbox'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send announcement' }));
    expect(
      await within(dialog).findByText(/No parent has a valid phone number/),
    ).toBeInTheDocument();
  });
});
