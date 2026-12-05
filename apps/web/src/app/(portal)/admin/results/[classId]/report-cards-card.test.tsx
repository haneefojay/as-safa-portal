import type { JobStatus } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { JOB_POLL_MS, ReportCardsCard } from './report-cards-card';

vi.mock('@/lib/download', () => ({ downloadFile: vi.fn() }));
const download = vi.mocked(downloadFile);

const CLASS_ID = '3d1c2b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const TERM_ID = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const JOB_ID = 'c0ffee00-1234-4abc-8def-0123456789ab';

const job = (state: JobStatus['state'], done: number): JobStatus => ({
  jobId: JOB_ID,
  state,
  progress: { done, total: 40 },
  downloadUrl: state === 'completed' ? `/api/v1/jobs/${JOB_ID}/download` : null,
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ReportCardsCard
        classId={CLASS_ID}
        termId={TERM_ID}
        className="JSS2"
        term="First Term, 2026/2027"
        studentCount={40}
        broadsheetHref={`/admin/results/${CLASS_ID}/broadsheet`}
      />
    </QueryClientProvider>,
  );
  return userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
}

describe('ReportCardsCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    download.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('links to the broadsheet', () => {
    setup();
    expect(screen.getByRole('link', { name: 'Open broadsheet' })).toHaveAttribute(
      'href',
      `/admin/results/${CLASS_ID}/broadsheet`,
    );
  });

  it('starts the job, shows progress every 2 seconds, then downloads the PDF', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ jobId: JOB_ID });
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(job('active', 10))
      .mockResolvedValueOnce(job('active', 30))
      .mockResolvedValue(job('completed', 40));
    download.mockResolvedValue('JSS2.pdf');
    const user = setup();

    await user.click(screen.getByRole('button', { name: 'Print all report cards' }));
    expect(post).toHaveBeenCalledWith(
      `/classes/${CLASS_ID}/terms/${TERM_ID}/report-cards/bulk-pdf`,
    );
    expect(await screen.findByText('Printing report cards (10 of 40)…')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');

    await act(() => vi.advanceTimersByTimeAsync(JOB_POLL_MS));
    expect(await screen.findByText('Printing report cards (30 of 40)…')).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(JOB_POLL_MS));
    await user.click(await screen.findByRole('button', { name: 'Download PDF' }));
    expect(get).toHaveBeenCalledWith(`/jobs/${JOB_ID}`, expect.anything());
    expect(download).toHaveBeenCalledWith(
      `/jobs/${JOB_ID}/download`,
      'JSS2 report cards, First Term, 2026/2027.pdf',
    );

    // Finished: no more polling.
    const calls = get.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(JOB_POLL_MS * 3));
    expect(get).toHaveBeenCalledTimes(calls);
  });

  it('offers to try again when the job fails, starting a new one', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ jobId: JOB_ID });
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(job('failed', 20))
      .mockResolvedValue(job('waiting', 0));
    const user = setup();

    await user.click(screen.getByRole('button', { name: 'Print all report cards' }));
    expect(await screen.findByText('Printing stopped before it finished.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(post).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Waiting to start…')).toBeInTheDocument();
  });

  it('explains when the file has expired', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ jobId: JOB_ID });
    vi.spyOn(apiClient, 'get').mockResolvedValue(job('expired', 40));
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Print all report cards' }));
    expect(await screen.findByText('The printed file has been deleted.')).toBeInTheDocument();
  });

  it('says when printing could not start', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'down' }),
    );
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Print all report cards' }));
    expect(await screen.findByText('Printing could not start.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
