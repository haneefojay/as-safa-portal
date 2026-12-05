import type { SmsBalance, SmsLogItem, SmsLogList, SmsStatusCounts } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { publicationId, smsRow } from './fixtures';
import { SmsLog } from './sms-log';

let search = new URLSearchParams();
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/sms',
  useSearchParams: () => search,
}));
vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const counts: SmsStatusCounts = {
  pending: 0,
  queued: 0,
  sent: 3,
  delivered: 0,
  failed: 2,
  undeliverable: 1,
  total: 6,
};

function mockApi({
  items,
  balance = null,
}: {
  items: SmsLogItem[];
  balance?: SmsBalance['balance'];
}) {
  const list: SmsLogList = { items, page: 1, pageSize: 25, total: items.length };
  vi.spyOn(apiClient, 'get').mockImplementation((path: string) => {
    if (path === '/sms-logs') return Promise.resolve(list);
    if (path === '/sms-logs/summary') return Promise.resolve(counts);
    if (path === '/sms/balance') return Promise.resolve({ balance });
    return Promise.reject(new Error(`unexpected ${path}`));
  });
  return vi.spyOn(apiClient, 'post');
}

function renderLog(canSendAnnouncements = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SmsLog canSendAnnouncements={canSendAnnouncements} />
    </QueryClientProvider>,
  );
}

/** The table and the phone card list both render rows; the table is enough here. */
const table = () => screen.getByRole('table', { name: 'SMS log' });

describe('SmsLog', () => {
  beforeEach(() => {
    search = new URLSearchParams();
    replace.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('offers Retry only on failed texts and a resend link on refused ones', async () => {
    const failed = smsRow({ status: 'FAILED', lastError: 'Timeout', studentName: 'Okafor Tunde' });
    const refused = smsRow({ status: 'UNDELIVERABLE', studentName: 'Musa Halima' });
    mockApi({ items: [smsRow(), failed, refused] });
    renderLog();

    await screen.findAllByText('Results link for Okafor Tunde');
    const rows = within(table()).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).queryByRole('button')).toBeNull();
    expect(within(rows[0]!).getByText('0803 *** *567')).toBeInTheDocument();
    expect(
      within(rows[1]!).getByRole('button', { name: 'Retry text to Okafor Tunde' }),
    ).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Network said: Timeout')).toBeInTheDocument();
    expect(within(rows[2]!).queryByRole('button')).toBeNull();
    expect(within(rows[2]!).getByRole('link', { name: 'Resend results link' })).toHaveAttribute(
      'href',
      `/admin/results/${refused.classId}/students/${refused.enrollmentId}?termId=${refused.termId}`,
    );
  });

  it('retries one failed text and refreshes the list', async () => {
    const failed = smsRow({ status: 'FAILED', studentName: 'Okafor Tunde' });
    const post = mockApi({ items: [failed] });
    post.mockResolvedValue({ ...failed, status: 'QUEUED' });
    renderLog();

    await userEvent.click(
      await within(await screen.findByRole('table', { name: 'SMS log' })).findByRole('button', {
        name: 'Retry text to Okafor Tunde',
      }),
    );
    expect(post).toHaveBeenCalledWith(`/sms-logs/${failed.id}/retry`);
    await waitFor(() =>
      expect(
        vi.mocked(apiClient.get).mock.calls.filter(([path]) => path === '/sms-logs'),
      ).toHaveLength(2),
    );
  });

  it('retries every failed text of one class after confirming', async () => {
    search = new URLSearchParams({ kind: 'RESULTS_LINK', sourceId: publicationId });
    const post = mockApi({ items: [smsRow({ status: 'FAILED' })] });
    post.mockResolvedValue({ requeued: 2 });
    renderLog();

    expect(screen.getByText('One class’s results texts')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Retry 2 failed texts' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/about 2 SMS units/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retry 2 failed texts' }));
    expect(post).toHaveBeenCalledWith('/sms-logs/retry-failed', {
      kind: 'RESULTS_LINK',
      sourceId: publicationId,
    });
  });

  it('removing the source chip shows every text again', async () => {
    search = new URLSearchParams({ kind: 'RESULTS_LINK', sourceId: publicationId });
    mockApi({ items: [] });
    renderLog();
    await userEvent.click(screen.getByRole('button', { name: 'Show all texts' }));
    expect(replace).toHaveBeenCalledWith('/admin/sms?kind=RESULTS_LINK', { scroll: false });
  });

  it('hides the balance when the provider cannot report it, and shows it when it can', async () => {
    mockApi({ items: [smsRow()] });
    renderLog();
    await screen.findAllByText('Results link for Bello Aisha');
    expect(screen.queryByText(/SMS credit left/)).toBeNull();

    vi.restoreAllMocks();
    mockApi({ items: [smsRow()], balance: { amount: 1250, unit: 'units' } });
    renderLog();
    expect(await screen.findByText(/SMS credit left/)).toHaveTextContent('1,250 units');
  });

  it('explains the statuses in plain words', async () => {
    mockApi({ items: [] });
    renderLog();
    expect(await screen.findByText('No texts sent yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByText('What the statuses mean'));
    expect(screen.getAllByText(/network/i).length).toBeGreaterThan(0);
  });

  it('gives an Admin no retry for announcement texts, only for results texts (Q11)', async () => {
    const announcementRow = smsRow({
      kind: 'ANNOUNCEMENT',
      status: 'FAILED',
      studentName: null,
      enrollmentId: null,
      classId: null,
      termId: null,
    });
    const resultsRow = smsRow({ status: 'FAILED', studentName: 'Okafor Tunde' });
    mockApi({ items: [announcementRow, resultsRow] });
    renderLog(false);

    await screen.findAllByText('Results link for Okafor Tunde');
    const rows = within(table()).getAllByRole('row').slice(1);
    expect(within(rows[0]!).queryByRole('button')).toBeNull();
    expect(
      within(rows[1]!).getByRole('button', { name: 'Retry text to Okafor Tunde' }),
    ).toBeInTheDocument();
  });

  it('gives an Admin no Retry failed for one announcement', async () => {
    search = new URLSearchParams({ kind: 'ANNOUNCEMENT', sourceId: publicationId });
    mockApi({ items: [smsRow({ kind: 'ANNOUNCEMENT', status: 'FAILED' })] });
    renderLog(false);
    expect(await screen.findByText('One announcement')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        vi.mocked(apiClient.get).mock.calls.some(([path]) => path === '/sms-logs/summary'),
      ).toBe(true),
    );
    expect(screen.queryByRole('button', { name: /Retry \d+ failed/ })).toBeNull();
  });
});
