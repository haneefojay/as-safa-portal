import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { BATCH_ID, detail, stagedBatch } from './fixtures';
import { ReviewStep } from './review-step';

const replace = vi.fn();
const push = vi.fn();
let search = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push }),
  usePathname: () => `/admin/imports/${BATCH_ID}`,
  useSearchParams: () => search,
}));

function setup(batch = stagedBatch()) {
  vi.spyOn(apiClient, 'get').mockResolvedValue(detail(batch));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ReviewStep batch={batch} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const networkError = () => new ApiError({ status: 0, code: 'NETWORK_ERROR', message: '' });

describe('ReviewStep', () => {
  beforeEach(() => {
    replace.mockReset();
    push.mockReset();
    search = new URLSearchParams();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists every error of a row, each naming its column', async () => {
    setup();
    const table = screen.getByRole('table', { name: 'Rows in JSS1 list.xlsx' });
    expect(
      await within(table).findByText('Parent phone: Not a valid Nigerian mobile number.'),
    ).toBeInTheDocument();
    expect(within(table).getByText('Class: No class called "JSS 9".')).toBeInTheDocument();
    expect(within(table).getByText('Adeyemi, Tunde')).toBeInTheDocument();
  });

  it('filters the rows with the summary chips, and a second click shows all again', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: /Have errors\s*2/ }));
    expect(replace).toHaveBeenLastCalledWith(`/admin/imports/${BATCH_ID}?status=invalid`, {
      scroll: false,
    });
    expect(apiClient.get).toHaveBeenCalledWith(`/imports/${BATCH_ID}`, {
      signal: expect.any(AbortSignal),
      query: { status: null, page: 1, pageSize: 25 },
    });
  });

  it('counts the import button by mode, and disables it when nothing can be imported', async () => {
    const user = setup(
      stagedBatch({
        summary: { total: 6, valid: 5, invalid: 1, duplicates: 0, updates: 2, creates: 3 },
      }),
    );
    expect(screen.getByRole('button', { name: 'Import 3 valid rows' })).toBeEnabled();
    await user.click(screen.getByLabelText('Add new students and update existing ones'));
    expect(screen.getByRole('button', { name: 'Import 5 valid rows' })).toBeEnabled();
  });

  it('disables the import when every row has errors', () => {
    setup(
      stagedBatch({
        summary: { total: 2, valid: 0, invalid: 2, duplicates: 0, updates: 0, creates: 0 },
      }),
    );
    expect(screen.getByRole('button', { name: 'Import 0 valid rows' })).toBeDisabled();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('after a dropped connection, retries the commit with the same Idempotency-Key', async () => {
    const user = setup();
    const post = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce({
        created: 3,
        updated: 0,
        skipped: 3,
        credentialsAvailableUntil: '2026-12-04T10:30:00.000Z',
      });

    await user.click(screen.getByRole('button', { name: 'Import 3 valid rows' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Import 3 students?' });
    await user.click(within(dialog).getByRole('button', { name: 'Import 3 rows' }));

    expect(await screen.findByText('We could not confirm the import was saved')).toBeVisible();
    expect(screen.getByText(/Trying again is safe/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(post).toHaveBeenCalledTimes(2);
    type Call = [string, unknown, { headers: Record<string, string> }];
    const [first, second] = post.mock.calls as [Call, Call];
    expect(first[0]).toBe(`/imports/${BATCH_ID}/commit`);
    expect(first[1]).toEqual({ mode: 'create-only' });
    expect(first[2].headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(second[2].headers['Idempotency-Key']).toBe(first[2].headers['Idempotency-Key']);
  });

  it('keeps an error the API explains inside the dialog', async () => {
    const user = setup();
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'IMPORT_NOTHING_TO_COMMIT',
        message: 'There are no valid rows to import. Fix the errors and upload the file again.',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Import 3 valid rows' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Import 3 rows' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'There are no valid rows to import.',
    );
  });
});
