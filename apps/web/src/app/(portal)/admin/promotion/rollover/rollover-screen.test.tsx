import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ids, preview, schoolClasses, sessions } from '../fixtures';
import { NextSteps } from './next-steps';
import { RolloverScreen } from './rollover-screen';

vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh }),
  usePathname: () => '/admin/promotion/rollover',
  useSearchParams: () => new URLSearchParams(),
}));

const targets = [sessions[0]!];
const result = {
  fromSessionId: ids.session,
  toSessionId: ids.nextSession,
  applied: 40,
  enrollmentsCreated: 32,
  alreadyEnrolled: 0,
  graduated: 6,
  withdrawn: 2,
  needsDepartment: 3,
  skipped: 0,
};

describe('RolloverScreen', () => {
  it('blocks Apply while students have no decision or conflict', () => {
    render(
      <RolloverScreen
        preview={preview({
          decided: 38,
          canApply: false,
          missing: [
            {
              enrollmentId: 'e1',
              studentId: 's1',
              admissionNumber: 'ASA/2026/011',
              firstName: 'Ifeoma',
              lastName: 'Nwosu',
              className: 'JSS1 A',
            },
          ],
          conflicts: [
            {
              enrollmentId: 'e2',
              studentId: 's2',
              admissionNumber: 'ASA/2026/012',
              firstName: 'Musa',
              lastName: 'Garba',
              className: 'JSS1 A',
              existingClassName: 'JSS2 B',
              message: 'Musa Garba is already in JSS2 B for 2027/2028, not JSS2 A.',
            },
          ],
        })}
        targets={targets}
        classes={schoolClasses}
      />,
    );
    expect(screen.getByText('1 student has no decision yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'JSS1 A' })).toHaveAttribute(
      'href',
      `/admin/promotion/${ids.jss1a}?sessionId=${ids.session}`,
    );
    expect(
      screen.getByText('Musa Garba is already in JSS2 B for 2027/2028, not JSS2 A.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply rollover' })).toBeDisabled();
  });

  it('needs the session name typed, then shows the result and next steps', async () => {
    const apply = vi.fn().mockResolvedValue(result);
    render(
      <RolloverScreen
        preview={preview()}
        targets={targets}
        classes={schoolClasses}
        apply={apply}
      />,
    );
    expect(screen.getByRole('row', { name: /JSS2 A 30 0 30/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Apply rollover' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'This will move 32 students into 2027/2028, mark 6 as graduated and mark 2 as withdrawn',
    );
    const confirm = within(dialog).getByRole('button', { name: 'Apply rollover' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox'), '2027/2028');
    await userEvent.click(confirm);

    expect(apply).toHaveBeenCalledWith(ids.nextSession, expect.any(String));
    expect(
      await screen.findByText('2026/2027 has been rolled into 2027/2028.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('3 students moved into SS from JSS without a department.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to sessions and terms' })).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it('shows the next steps straight away when an earlier run applied everything', () => {
    render(
      <RolloverScreen
        preview={preview({ alreadyApplied: 40, nextClasses: [], graduated: 0, withdrawn: 0 })}
        targets={targets}
        classes={schoolClasses}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Apply rollover' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Copy class subjects' })).toBeInTheDocument();
  });
});

describe('NextSteps', () => {
  const props = {
    fromSessionId: ids.session,
    fromSessionName: '2026/2027',
    toSessionId: ids.nextSession,
    toSessionName: '2027/2028',
    classes: schoolClasses,
    needsDepartment: null,
  };

  it('copies subjects class by class and offers a retry for failures', async () => {
    const copySubjects = vi
      .fn<(classId: string) => Promise<unknown>>()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({});
    render(<NextSteps {...props} copySubjects={copySubjects} copyAssignments={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Copy subjects for all 3 classes' }));
    expect(await screen.findByText('Done for 2 of 3 classes.')).toBeInTheDocument();
    expect(copySubjects.mock.calls.map((call) => call[0])).toEqual([
      ids.jss1a,
      ids.jss2a,
      ids.ss1a,
    ]);

    await userEvent.click(screen.getByRole('button', { name: 'Try again for 1 class' }));
    expect(copySubjects).toHaveBeenLastCalledWith(ids.jss2a);
    expect(await screen.findByText('Done for 1 of 1 class.')).toBeInTheDocument();
  });

  it('reports copied and skipped teacher assignments', async () => {
    const copyAssignments = vi.fn().mockResolvedValue({
      teachingAssignmentsCopied: 12,
      classTeachersCopied: 1,
      skipped: [
        {
          kind: 'TEACHING',
          className: 'SS1 A',
          subjectName: 'Physics',
          teacherName: 'Ngozi Eze',
          reason: 'SUBJECT_NOT_IN_CLASS',
        },
      ],
    });
    render(<NextSteps {...props} copySubjects={vi.fn()} copyAssignments={copyAssignments} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy teacher assignments' }));
    expect(
      await screen.findByText('Copied 12 subject teachers and 1 class teacher.'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 skipped')).toBeInTheDocument();
    expect(screen.getByText(/Copy class subjects first\./)).toBeInTheDocument();
  });

  it('links SS classes to their Students and Subject selection tabs for the new session', () => {
    render(<NextSteps {...props} copySubjects={vi.fn()} copyAssignments={vi.fn()} />);
    const links = screen.getAllByRole('link', { name: 'SS1 A' });
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      `/admin/academics/classes/${ids.ss1a}?tab=students&sessionId=${ids.nextSession}`,
      `/admin/academics/classes/${ids.ss1a}?tab=selection&sessionId=${ids.nextSession}`,
    ]);
  });
});
