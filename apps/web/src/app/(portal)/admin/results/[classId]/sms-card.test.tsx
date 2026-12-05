import type { Publication, SmsLogList } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { classId, publicationId, smsRow, termId } from '../../sms/fixtures';
import { SmsCard } from './sms-card';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const sms = { pending: 0, sent: 38, delivered: 2, failed: 1, undeliverable: 1, skipped: 2 };
const publication = {
  id: publicationId,
  classId,
  className: 'JSS2 A',
  status: 'PUBLISHED',
  version: 1,
  sms,
} as Publication;

function renderCard(value: Publication) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SmsCard publication={value} classId={classId} termId={termId} />
    </QueryClientProvider>,
  );
}

describe('SmsCard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is hidden before the class has been published', () => {
    const { container } = renderCard({ ...publication, id: null, sms: null });
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the counts, the texts that need attention and a link to the log', async () => {
    const get = vi.spyOn(apiClient, 'get').mockImplementation((_path, options) => {
      const status = (options?.query as { status?: string } | undefined)?.status;
      const items =
        status === 'FAILED'
          ? [smsRow({ status: 'FAILED', studentName: 'Okafor Tunde' })]
          : [smsRow({ status: 'UNDELIVERABLE', studentName: 'Musa Halima' })];
      return Promise.resolve({ items, page: 1, pageSize: 10, total: 1 } satisfies SmsLogList);
    });
    renderCard(publication);

    const counts = screen.getByText('Sent').closest('dl')!;
    expect(within(counts).getByText('Sent').nextSibling).toHaveTextContent('40');
    expect(within(counts).getByText('2 confirmed delivered')).toBeInTheDocument();
    expect(within(counts).getByText('No valid parent phone')).toBeInTheDocument();

    const list = await screen.findByRole('region', { name: 'Need attention' });
    expect(within(list).getByRole('button', { name: 'Retry text to Okafor Tunde' })).toBeVisible();
    expect(within(list).getByRole('link', { name: 'Resend results link' })).toBeVisible();
    expect(get).toHaveBeenCalledWith(
      '/sms-logs',
      expect.objectContaining({
        query: { kind: 'RESULTS_LINK', sourceId: publicationId, status: 'FAILED', pageSize: 10 },
      }),
    );
    expect(screen.getByRole('button', { name: 'Retry 1 failed text' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open these texts in the SMS log' })).toHaveAttribute(
      'href',
      `/admin/sms?kind=RESULTS_LINK&sourceId=${publicationId}`,
    );
  });

  it('asks for no rows when every text went out', () => {
    const get = vi.spyOn(apiClient, 'get');
    renderCard({ ...publication, sms: { ...sms, failed: 0, undeliverable: 0 } });
    expect(screen.queryByText('Need attention')).toBeNull();
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
