import type { ImportBatch, MeResponse } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/providers/auth-provider';
import { ApiError, apiClient } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { DoneStep } from './done-step';
import { ADMIN, BATCH_ID, OTHER_ADMIN, committedBatch, detail } from './fixtures';

vi.mock('@/lib/download', () => ({ downloadFile: vi.fn() }));
const download = vi.mocked(downloadFile);

const me: MeResponse = {
  user: {
    id: ADMIN.id,
    role: 'ADMIN',
    displayName: ADMIN.displayName,
    mustChangePassword: false,
    loginId: 'flawal',
  },
  profile: { kind: 'ADMIN' },
};

function setup(batch: ImportBatch) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider me={me}>
        <DoneStep batch={batch} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('DoneStep', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-04T09:40:00Z') });
    download.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('offers the one-time download, with the time it is deleted', async () => {
    download.mockResolvedValue('login-details.zip');
    const user = setup(committedBatch());

    expect(screen.getByRole('heading', { name: 'Import saved' })).toHaveFocus();
    expect(screen.getByText('You can download these once only')).toBeVisible();
    expect(screen.getByText(/or at 11:30 if nobody downloads them/)).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: 'Download login details (one time only)' }),
    );
    expect(download).toHaveBeenCalledWith(
      `/imports/${BATCH_ID}/credentials.zip`,
      'login-details.zip',
    );
  });

  it('says when and by whom the details were downloaded', () => {
    setup(
      committedBatch({
        credentialsDownloadedAt: '2026-12-04T09:42:00.000Z',
        credentialsDownloadedBy: ADMIN,
      }),
    );
    expect(screen.getByText(/Downloaded at 10:42 on 4 Dec 2026 by you\./)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /Download login details/ }),
    ).not.toBeInTheDocument();
  });

  it('names another Admin who downloaded them', () => {
    setup(
      committedBatch({
        credentialsDownloadedAt: '2026-12-04T09:42:00.000Z',
        credentialsDownloadedBy: OTHER_ADMIN,
      }),
    );
    expect(screen.getByText(/by Musa Abdullahi\./)).toBeVisible();
  });

  it('explains the password-reset fallback after the hour has passed', () => {
    vi.setSystemTime(new Date('2026-12-04T10:31:00Z'));
    setup(committedBatch());
    expect(screen.getByText('The login details are no longer available')).toBeVisible();
    expect(screen.getByText(/Reset each new student’s password/)).toBeVisible();
  });

  it('when the download breaks after the server released it, says only resets help now', async () => {
    download.mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: '' }));
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      detail(
        committedBatch({
          credentialsDownloadedAt: '2026-12-04T09:41:00.000Z',
          credentialsDownloadedBy: ADMIN,
        }),
      ),
    );
    const user = setup(committedBatch());

    await user.click(
      screen.getByRole('button', { name: 'Download login details (one time only)' }),
    );

    expect(await screen.findByText('The download did not finish')).toBeVisible();
    expect(screen.getByText(/cannot be downloaded again/)).toBeVisible();
  });

  it('when the download fails before the server released it, lets the Admin try again', async () => {
    download.mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: '' }));
    vi.spyOn(apiClient, 'get').mockResolvedValue(detail(committedBatch()));
    const user = setup(committedBatch());

    await user.click(
      screen.getByRole('button', { name: 'Download login details (one time only)' }),
    );

    expect(await screen.findByText('Could not download the login details')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Download login details (one time only)' }),
    ).toBeEnabled();
  });

  it('points to the rows with errors and a new upload', () => {
    setup(committedBatch());
    expect(screen.getByRole('heading', { name: '3 rows were not imported' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Download rows with errors' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Upload corrected rows' })).toHaveAttribute(
      'href',
      '/admin/imports/new?type=students',
    );
  });
});
