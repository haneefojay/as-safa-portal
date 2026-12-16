import type { Paginated, StudentListItem } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { StudentsList } from './students-list';

let search = new URLSearchParams();
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/students',
  useSearchParams: () => search,
}));

const aisha: StudentListItem = {
  id: '0b6f3c1e-1d2a-4c5b-9e8f-7a6b5c4d3e2f',
  studentNumber: 'STU-0001',
  admissionNumber: 'ASA/2024/015',
  firstName: 'Aisha',
  middleName: null,
  lastName: 'Bello',
  parentPhoneMasked: '+234803****567',
  status: 'ACTIVE',
  className: 'JSS1',
};

function mockList(items: StudentListItem[] = [aisha]) {
  const list: Paginated<StudentListItem> = { items, page: 1, pageSize: 25, total: items.length };
  return vi.spyOn(apiClient, 'get').mockResolvedValue(list);
}

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <StudentsList options={{ classes: [], departments: [] }} />
    </QueryClientProvider>,
  );
}

describe('StudentsList', () => {
  beforeEach(() => {
    search = new URLSearchParams();
    replace.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('lists active students by default, never mixed with withdrawn ones', async () => {
    const get = mockList();
    renderList();
    await screen.findAllByText('Bello, Aisha');
    expect(get).toHaveBeenCalledWith(
      '/students',
      expect.objectContaining({ query: expect.objectContaining({ status: 'ACTIVE' }) }),
    );
    expect(screen.getByRole('tab', { name: 'Active' })).toHaveAttribute('aria-selected', 'true');
  });

  it('the Withdrawn tab puts the status in the URL; its empty state explains', async () => {
    mockList();
    renderList();
    await screen.findAllByText('Bello, Aisha');
    await userEvent.click(screen.getByRole('tab', { name: 'Withdrawn' }));
    expect(replace).toHaveBeenCalledWith('/admin/students?status=WITHDRAWN', { scroll: false });

    vi.restoreAllMocks();
    const get = mockList([]);
    search = new URLSearchParams('status=WITHDRAWN');
    renderList();
    expect(await screen.findByText('No withdrawn students.')).toBeInTheDocument();
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        '/students',
        expect.objectContaining({ query: expect.objectContaining({ status: 'WITHDRAWN' }) }),
      ),
    );
  });
});
