import type { ClassStudent, ClassStudentList } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { StudentsTab } from './students-tab';

vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

let n = 0;
function classStudent(overrides: Partial<ClassStudent>): ClassStudent {
  n += 1;
  return {
    enrollmentId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    studentId: `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`,
    studentNumber: `STU-${n}`,
    admissionNumber: `ASA/2024/${String(n).padStart(3, '0')}`,
    firstName: 'Aisha',
    middleName: null,
    lastName: 'Bello',
    studentStatus: 'ACTIVE',
    departmentId: null,
    departmentName: null,
    subjectCount: null,
    ...overrides,
  };
}

describe('StudentsTab', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists withdrawn students apart from the class, in a collapsed section', async () => {
    const list: ClassStudentList = {
      classId: '00000000-0000-4000-8000-0000000000aa',
      sessionId: '00000000-0000-4000-8000-0000000000bb',
      items: [
        classStudent({ firstName: 'Aisha', lastName: 'Bello' }),
        classStudent({ firstName: 'Tunde', lastName: 'Okafor' }),
        classStudent({ firstName: 'Adamu', lastName: 'Abubakar', studentStatus: 'WITHDRAWN' }),
      ],
    };
    vi.spyOn(apiClient, 'get').mockResolvedValue(list);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <StudentsTab
          schoolClass={{
            id: list.classId,
            name: 'JSS1',
            level: 'JSS',
            sortOrder: 10,
            isActive: true,
          }}
          isSs={false}
          session={{
            id: list.sessionId,
            name: '2026/2027',
            startDate: '2026-09-07',
            endDate: '2027-07-23',
            status: 'CURRENT',
          }}
          previousSession={null}
          onDirtyChange={() => {}}
        />
      </QueryClientProvider>,
    );

    await screen.findAllByText('Okafor, Tunde');
    const table = screen.getByRole('table', { name: 'JSS1 students' });
    expect(within(table).getByText('Okafor, Tunde')).toBeInTheDocument();
    expect(within(table).queryByText('Abubakar, Adamu')).toBeNull();
    expect(screen.getByText(/in 2026\/2027/)).toHaveTextContent('2 students in 2026/2027');

    const withdrawn = screen.getByText('Withdrawn (1)').closest('details')!;
    expect(withdrawn).not.toHaveAttribute('open');
    expect(within(withdrawn).getByRole('link', { name: 'Abubakar, Adamu' })).toHaveAttribute(
      'href',
      `/admin/students/${list.items[2]!.studentId}`,
    );
  });
});
