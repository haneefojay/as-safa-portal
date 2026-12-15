import type { JobStatus } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { JOB_POLL_MS } from '../results/[classId]/report-cards-card';
import { DataExport } from './data-export';

vi.mock('@/lib/download', () => ({ downloadFile: vi.fn() }));
const download = vi.mocked(downloadFile);

const JOB_ID = 'c0ffee00-1234-4abc-8def-0123456789ab';

const job = (state: JobStatus['state'], done = 0): JobStatus => ({
  jobId: JOB_ID,
  state,
  progress: { done, total: 7 },
  downloadUrl: state === 'completed' ? `/api/v1/jobs/${JOB_ID}/download` : null,
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DataExport />
    </QueryClientProvider>,
  );
  return userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
}

describe('DataExport', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    download.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('says what is and is not in the export', () => {
    setup();
    expect(screen.getByText('Results for every term, one sheet per class')).toBeInTheDocument();
    expect(
      screen.getByText('Passwords, parent link codes, SMS texts, photos and signatures.'),
    ).toBeInTheDocument();
  });

  it('starts the export, shows progress, then downloads the zip', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ jobId: JOB_ID });
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(job('active', 3))
      .mockResolvedValue(job('completed', 7));
    download.mockResolvedValue('As-Safa_data_export_2026-12-15.zip');
    const user = setup();

    await user.click(screen.getByRole('button', { name: 'Export all school data' }));
    expect(post).toHaveBeenCalledWith('/exports/full');
    expect(await screen.findByText('Preparing files (3 of 7)…')).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(JOB_POLL_MS));
    await user.click(await screen.findByRole('button', { name: 'Download zip' }));
    expect(download).toHaveBeenCalledWith(`/jobs/${JOB_ID}/download`, 'School data export.zip');
  });

  it('shows why the export could not start, and lets the Admin try again', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL', message: 'Boom' }),
    );
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Export all school data' }));
    expect(await screen.findByText('The export could not start.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('offers a fresh export once the file has expired', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ jobId: JOB_ID });
    vi.spyOn(apiClient, 'get').mockResolvedValue(job('expired', 7));
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Export all school data' }));
    expect(await screen.findByText('The export file has been deleted.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows a download error without losing the finished export', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ jobId: JOB_ID });
    vi.spyOn(apiClient, 'get').mockResolvedValue(job('completed', 7));
    download.mockRejectedValue(
      new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Could not reach the server.' }),
    );
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Export all school data' }));
    await user.click(await screen.findByRole('button', { name: 'Download zip' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download zip' })).toBeInTheDocument();
  });
});
