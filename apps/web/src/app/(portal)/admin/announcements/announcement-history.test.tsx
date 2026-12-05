import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { AnnouncementHistory } from './announcement-history';
import { announcement } from './fixtures';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/admin/announcements',
  useSearchParams: () => new URLSearchParams(),
}));

function renderHistory(items: ReturnType<typeof announcement>[], canSend = true) {
  vi.spyOn(apiClient, 'get').mockImplementation((path: string) =>
    path === '/announcements'
      ? Promise.resolve({ items, page: 1, pageSize: 25, total: items.length })
      : Promise.resolve(items[0]),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AnnouncementHistory canSend={canSend} />
    </QueryClientProvider>,
  );
}

describe('AnnouncementHistory', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists message, date, sender, parents and text counts', async () => {
    renderHistory([announcement()]);
    expect(await screen.findByText(announcement().message)).toBeInTheDocument();
    expect(screen.getByText(/by Mrs Adebayo/)).toHaveTextContent(
      '4 Dec 2026, 10:00, by Mrs Adebayo. 120 parents, 1 SMS unit each.',
    );
    expect(screen.getByText(/118 sent, 2 failed/)).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('shows progress while an announcement is still sending', async () => {
    renderHistory([
      announcement({
        status: 'SENDING',
        sms: {
          pending: 10,
          queued: 30,
          sent: 80,
          delivered: 0,
          failed: 0,
          undeliverable: 0,
          total: 120,
        },
      }),
    ]);
    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '80');
    expect(screen.getByText(/80 sent, 40 waiting/)).toBeInTheDocument();
  });

  it('invites the first announcement when there are none', async () => {
    renderHistory([]);
    expect(await screen.findByText('No announcements sent yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New announcement' })).toHaveAttribute(
      'href',
      '/admin/announcements/new',
    );
  });

  it('offers no New announcement to an Admin, who cannot send (Q11)', async () => {
    renderHistory([], false);
    expect(
      await screen.findByText('Announcements the Super Admin sends to parents appear here.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New announcement' })).toBeNull();
  });
});
