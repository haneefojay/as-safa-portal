import type { Student } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { StudentProfile } from './student-profile';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/students/x',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const student: Student = {
  id: '0b6f3c1e-1d2a-4c5b-9e8f-7a6b5c4d3e2f',
  studentNumber: 'STU-0001',
  admissionNumber: 'ASA/2024/015',
  firstName: 'Aisha',
  middleName: null,
  lastName: 'Bello',
  dateOfBirth: '2014-05-01',
  age: 12,
  parentPhone: '+2348031234567',
  homeAddress: '12 Lagos-Badagry Expressway, Agbara',
  stateOfOrigin: 'Ogun',
  residency: 'DAY',
  status: 'ACTIVE',
  hasPhoto: false,
  currentEnrollment: null,
  account: { status: 'ACTIVE', mustChangePassword: true, lastLoginAt: null },
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
};

function renderProfile(canDelete: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(apiClient, 'get').mockResolvedValue(student);
  render(
    <QueryClientProvider client={client}>
      <StudentProfile
        initialStudent={student}
        options={{ classes: [], departments: [] }}
        canDelete={canDelete}
      />
    </QueryClientProvider>,
  );
}

describe('StudentProfile: permanent delete (ADR-0024)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    replace.mockClear();
  });

  it('Admins do not see Delete permanently', async () => {
    renderProfile(false);
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Deactivate' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Delete permanently' })).toBeNull();
  });

  it('the Super Admin confirms, the record is deleted and the list opens', async () => {
    const remove = vi.spyOn(apiClient, 'delete').mockResolvedValue(undefined);
    renderProfile(true);
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete permanently' }));

    const confirm = screen.getByRole('button', { name: 'Delete permanently' });
    expect(confirm).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /cannot be undone/ }));
    await userEvent.click(confirm);

    expect(remove).toHaveBeenCalledWith(`/students/${student.id}`);
    expect(replace).toHaveBeenCalledWith('/admin/students');
  });
});
