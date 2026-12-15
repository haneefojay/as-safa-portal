import type { ClassReview } from '@asafa/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PHOTOS_NOTICE_NAMES, PhotosNotice } from './photos-notice';

type Student = ClassReview['students'][number];

const student = (n: number, hasPhoto: boolean): Student => ({
  enrollmentId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  studentId: `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  admissionNumber: `ASA/2026/${String(n).padStart(3, '0')}`,
  firstName: 'Aisha',
  middleName: null,
  lastName: `Bello${n}`,
  hasPhoto,
  complete: true,
  missingSubjects: [],
  missingComment: false,
  missingConduct: false,
  average: 70,
  position: n,
});

describe('PhotosNotice', () => {
  it('lists students without a photo, each linked to their profile', () => {
    render(<PhotosNotice photosShown students={[student(1, true), student(2, false)]} />);
    expect(screen.getByText('1 student has no photo')).toBeInTheDocument();
    expect(screen.getByText(/does not stop publishing/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bello2, Aisha' })).toHaveAttribute(
      'href',
      '/admin/students/10000000-0000-4000-8000-000000000002',
    );
    expect(screen.queryByRole('link', { name: 'Bello1, Aisha' })).not.toBeInTheDocument();
  });

  it('keeps a long list short', () => {
    const students = Array.from({ length: 12 }, (_, i) => student(i + 1, false));
    render(<PhotosNotice photosShown students={students} />);
    expect(screen.getByText('12 students have no photo')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(PHOTOS_NOTICE_NAMES);
    expect(screen.getByText('and 4 more')).toBeInTheDocument();
  });

  it('says nothing when photos are off or everyone has one', () => {
    const { container, rerender } = render(
      <PhotosNotice photosShown={false} students={[student(1, false)]} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<PhotosNotice photosShown students={[student(1, true)]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
