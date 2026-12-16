import type { Paginated, SchoolClass } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { ClassesManager } from './classes-manager';

vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const typo: SchoolClass = {
  id: '0b6f3c1e-1d2a-4c5b-9e8f-7a6b5c4d3e2f',
  name: 'JSS 1Z',
  level: 'JSS',
  sortOrder: 10,
  isActive: true,
};
const initial: Paginated<SchoolClass> = { items: [typo], page: 1, pageSize: 100, total: 1 };

function renderManager(canDelete: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(apiClient, 'get').mockResolvedValue(initial);
  render(
    <QueryClientProvider client={client}>
      <ClassesManager initial={initial} canDelete={canDelete} />
    </QueryClientProvider>,
  );
}

async function openDelete() {
  await userEvent.click(screen.getByRole('button', { name: 'Actions for JSS 1Z' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete permanently' }));
  await userEvent.click(screen.getByRole('checkbox', { name: /cannot be undone/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
}

describe('ClassesManager: delete a class added by mistake (ADR-0025)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('Admins do not see Delete permanently', async () => {
    renderManager(false);
    await userEvent.click(screen.getByRole('button', { name: 'Actions for JSS 1Z' }));
    expect(await screen.findByRole('menuitem', { name: 'Deactivate' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Delete permanently' })).toBeNull();
  });

  it('the Super Admin ticks the statement and the class is deleted', async () => {
    const remove = vi.spyOn(apiClient, 'delete').mockResolvedValue(undefined);
    renderManager(true);
    await openDelete();
    expect(remove).toHaveBeenCalledWith(`/classes/${typo.id}`);
  });

  it('a class that was used shows why, in the dialog', async () => {
    const message =
      'Students have been placed in it, so JSS 1Z cannot be deleted. Deactivate it instead.';
    vi.spyOn(apiClient, 'delete').mockRejectedValue(
      new ApiError({ status: 409, code: 'CONFLICT', message }),
    );
    renderManager(true);
    await openDelete();
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
