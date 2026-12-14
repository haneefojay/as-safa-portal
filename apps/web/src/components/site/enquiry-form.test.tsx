import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { EnquiryForm } from './enquiry-form';

const SCHOOL_PHONE = '+2348076541750';

function setup() {
  const user = userEvent.setup();
  render(<EnquiryForm phone={SCHOOL_PHONE} />);
  return { user };
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Your name'), 'Mrs Aisha Bello');
  await user.type(screen.getByLabelText('Phone number'), '0803 123 4567');
  await user.type(screen.getByLabelText('Message'), 'Is there a place in Primary 3 for September?');
}

describe('EnquiryForm', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows inline errors and focuses the first one', async () => {
    const post = vi.spyOn(apiClient, 'post');
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Send enquiry' }));
    expect(await screen.findByText('Type your name.')).toBeInTheDocument();
    expect(screen.getByText('Type a message.')).toBeInTheDocument();
    expect(screen.getByLabelText('Your name')).toHaveFocus();
    expect(post).not.toHaveBeenCalled();
  });

  it('sends the phone as E.164, empty optional fields as null, and thanks the family', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ received: true });
    const { user } = setup();
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Send enquiry' }));

    expect(await screen.findByText('Thank you. The school will contact you.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/public/enquiries', {
      parentName: 'Mrs Aisha Bello',
      phone: '+2348031234567',
      email: null,
      childName: null,
      classOfInterest: null,
      message: 'Is there a place in Primary 3 for September?',
      website: '',
    });
    await waitFor(() => expect(screen.getByRole('status')).toHaveFocus());
  });

  it('asks the family to call when they have sent too many enquiries', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiError({ status: 429, code: 'RATE_LIMITED', message: 'Too many requests' }),
    );
    const { user } = setup();
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Send enquiry' }));
    expect(await screen.findByText(/call the school on 0807 654 1750/)).toBeInTheDocument();
  });

  it('keeps the honeypot away from people: hidden and out of the tab order', () => {
    setup();
    const honeypot = document.getElementById('enquiry-website');
    expect(honeypot).toHaveAttribute('tabindex', '-1');
    expect(honeypot?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Website' })).toBeNull();
  });
});
