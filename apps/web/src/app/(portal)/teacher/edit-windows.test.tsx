import { type MyEditWindow } from '@asafa/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EditWindows } from './edit-windows';

const CLASS = '7f9d3c1e-2a4b-4c5d-8e6f-1a2b3c4d5e6f';
const TERM = '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d';
const MATH = '2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e';

function openWindow(overrides: Partial<MyEditWindow> = {}): MyEditWindow {
  return {
    classId: CLASS,
    className: 'JSS2 A',
    term: { id: TERM, name: 'Second Term', sessionName: '2026/2027' },
    // 23:59 in Lagos.
    editableUntil: '2026-12-08T22:59:00.000Z',
    subjects: [{ subjectId: MATH, subjectName: 'Mathematics' }],
    isClassTeacher: false,
    ...overrides,
  };
}

describe('EditWindows', () => {
  it('renders nothing when no term is open for corrections', () => {
    const { container } = render(<EditWindows windows={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('links each subject to its past-term score sheet and says until when', () => {
    render(<EditWindows windows={[openWindow()]} />);
    expect(screen.getByRole('heading', { name: 'JSS2 A, Second Term 2026/2027' })).toBeVisible();
    expect(screen.getByText('8 Dec 2026, 23:59')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Mathematics scores' })).toHaveAttribute(
      'href',
      `/teacher/scores/${CLASS}/${MATH}?termId=${TERM}`,
    );
    expect(screen.queryByRole('link', { name: /comments/ })).not.toBeInTheDocument();
  });

  it('links the class teacher to the past-term comments', () => {
    render(<EditWindows windows={[openWindow({ subjects: [], isClassTeacher: true })]} />);
    expect(screen.getByRole('link', { name: 'Class teacher’s comments' })).toHaveAttribute(
      'href',
      `/teacher/comments/${CLASS}?termId=${TERM}`,
    );
  });
});
