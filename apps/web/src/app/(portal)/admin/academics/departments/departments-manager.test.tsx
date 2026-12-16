import type { Department, Paginated } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { DepartmentsManager } from './departments-manager';

vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const typo: Department = { id: '0b6f3c1e-1d2a-4c5b-9e8f-7a6b5c4d3e2f', name: 'Sceince' };
const initial: Paginated<Department> = { items: [typo], page: 1, pageSize: 100, total: 1 };

function renderManager() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(apiClient, 'get').mockResolvedValue(initial);
  render(
    <QueryClientProvider client={client}>
      <DepartmentsManager initial={initial} />
    </QueryClientProvider>,
  );
}

describe('DepartmentsManager: delete (ADR-0025)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('confirms, then deletes the department', async () => {
    const remove = vi.spyOn(apiClient, 'delete').mockResolvedValue(undefined);
    renderManager();
    await userEvent.click(screen.getByRole('button', { name: 'Delete Sceince' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete department' }));
    expect(remove).toHaveBeenCalledWith(`/departments/${typo.id}`);
  });

  it('a department in use shows why, in the dialog', async () => {
    const message =
      '3 class places use Sceince, so it cannot be deleted. Rename it instead, or move those students to another department first.';
    vi.spyOn(apiClient, 'delete').mockRejectedValue(
      new ApiError({ status: 409, code: 'CONFLICT', message }),
    );
    renderManager();
    await userEvent.click(screen.getByRole('button', { name: 'Delete Sceince' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete department' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
