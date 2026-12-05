import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { smsRow, termId } from '../../../../sms/fixtures';
import { ResendLinkButton } from './resend-link-button';

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/ui/sonner', () => ({ toast }));

const enrollmentId = '55555555-5555-4555-8555-555555555555';

function open() {
  render(<ResendLinkButton enrollmentId={enrollmentId} termId={termId} childName="Aisha Bello" />);
  return userEvent.click(screen.getByRole('button', { name: 'Resend results link' }));
}

describe('ResendLinkButton', () => {
  afterEach(() => vi.restoreAllMocks());

  it('says the old link stops working and what it costs, then sends with a key', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(smsRow({ status: 'PENDING' }));
    await open();
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Text a new results link to Aisha Bello’s parent?',
    });
    expect(dialog).toHaveTextContent('The old link stops working');
    expect(dialog).toHaveTextContent('about 1 SMS unit');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Send new link' }));
    expect(post).toHaveBeenCalledWith(
      `/enrollments/${enrollmentId}/terms/${termId}/parent-link/resend`,
      undefined,
      { headers: { 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) } },
    );
    expect(toast.success).toHaveBeenCalledWith('New results link sent to 0803 *** *567.');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('keeps the dialog open with the reason when the phone is not valid', async () => {
    const post = vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'NO_VALID_PHONE',
        message: "The parent's phone number is not a valid mobile number. Correct it first.",
      }),
    );
    await open();
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send new link' }));
    expect(await within(dialog).findByText(/not a valid mobile number/)).toBeInTheDocument();

    // Same opening, same key: a retry can never send a second text.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send new link' }));
    const keys = post.mock.calls.map(
      (call) => (call[2] as { headers: Record<string, string> }).headers['Idempotency-Key'],
    );
    expect(keys[0]).toBe(keys[1]);
  });
});
