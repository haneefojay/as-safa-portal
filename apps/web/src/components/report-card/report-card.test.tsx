import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { aishaCard, aishaPublicCard, manySubjectsCard, TINY_JPEG } from './fixtures';
import { ReportCard } from './report-card';

const table = () => screen.getByRole('table', { name: 'Subjects and scores' });

describe('ReportCard', () => {
  it('prints the school, the term as text, the student surname first and ABS', () => {
    render(<ReportCard card={aishaCard()} />);
    expect(screen.getByText('As-Safa Academy')).toBeInTheDocument();
    expect(screen.getByText('Montessori. English and Arabic speaking.')).toBeInTheDocument();
    expect(screen.getByText('Motto: A Journey to Excellence')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Student’s Report Card' })).toBeInTheDocument();
    expect(screen.getByText('First Term, 2026/2027')).toBeInTheDocument();
    expect(screen.getByText('BELLO Aisha Zainab')).toBeInTheDocument();
    expect(screen.getByText('ASA/2026/001')).toBeInTheDocument();
    const english = within(table()).getByRole('row', { name: /English Language/ });
    expect(within(english).getByText('ABS')).toBeInTheDocument();
    expect(within(english).getByText('59')).toBeInTheDocument();
    expect(screen.getByText('Next term begins:')).toBeInTheDocument();
    expect(screen.getByText('11 Jan 2027')).toBeInTheDocument();
  });

  it('numbers the subjects, with grade, class average and position but no remark', () => {
    render(<ReportCard card={aishaCard()} />);
    const headers = within(table())
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual([
      'S/N',
      'Subject',
      'Test 1 (20)',
      'Test 2 (20)',
      'Exam (60)',
      'Total (100)',
      'Grade',
      'Class average',
      'Position',
    ]);
    const maths = within(table()).getByRole('row', { name: /Mathematics/ });
    expect(within(maths).getByText('2')).toBeInTheDocument();
    expect(within(maths).getByText('2nd')).toBeInTheDocument();
    expect(within(maths).getByText('61.33')).toBeInTheDocument();
    expect(screen.queryByText('Remark')).not.toBeInTheDocument();
    expect(screen.getByText(/^Grades:/).parentElement).toHaveTextContent(
      'Grades: A 80–100 Excellent · B 70–79',
    );
  });

  it('puts position and number of students in the summary', () => {
    render(<ReportCard card={aishaCard()} />);
    const summary = screen.getByText('Position in class').closest('dl')!;
    expect(within(summary).getByText('3rd')).toBeInTheDocument();
    expect(within(summary).getByText('Number of students')).toBeInTheDocument();
    expect(within(summary).getByText('9')).toBeInTheDocument();
    expect(within(summary).getByText('69.00')).toBeInTheDocument();
    expect(within(summary).getByText('207 of 300')).toBeInTheDocument();
  });

  it('shows the affective domain out of 10 and attendance in days', () => {
    render(<ReportCard card={aishaCard()} />);
    const affective = screen.getByRole('region', { name: 'Affective domain (out of 10)' });
    expect(within(affective).getByText('Punctuality')).toBeInTheDocument();
    expect(within(affective).getByText('Punctuality').nextSibling).toHaveTextContent(/^9$/);
    // Score only: the heading says out of 10, and there are no bars.
    expect(within(affective).queryByText(/\/10/)).not.toBeInTheDocument();
    expect(affective.querySelector('[style*="width"]')).toBeNull();
    expect(
      within(affective)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['Punctuality', 'Neatness', 'Honesty', 'Cooperation', 'Attentiveness', 'Leadership']);
    const attendance = screen.getByRole('region', { name: 'Attendance (days)' });
    expect(within(attendance).getByText('Times school opened').nextSibling).toHaveTextContent('62');
    expect(within(attendance).getByText('Times present').nextSibling).toHaveTextContent('58');
    expect(within(attendance).getByText('Times absent').nextSibling).toHaveTextContent('4');
  });

  it('prints both remarks with their signatures', () => {
    render(<ReportCard card={aishaCard()} />);
    const teacher = screen.getByRole('region', { name: 'Class teacher’s remark' });
    expect(within(teacher).getByText('A hardworking student.')).toBeInTheDocument();
    expect(
      within(teacher).getByRole('img', { name: 'Signature: Fatimah Adewale, Class teacher' }),
    ).toBeInTheDocument();
    const head = screen.getByRole('region', { name: 'Head Teacher’s remark' });
    expect(within(head).getByText('Keep it up, Aisha.')).toBeInTheDocument();
    expect(within(head).getByRole('img', { name: 'Signature: Head Teacher' })).toBeInTheDocument();
  });

  it('uses the head title from settings and leaves out a missing signature image', () => {
    const card = aishaCard();
    render(
      <ReportCard
        card={{
          ...card,
          signatures: { classTeacher: null, head: { title: 'Principal', image: null } },
        }}
      />,
    );
    expect(screen.getByRole('region', { name: 'Principal’s remark' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Signature/ })).not.toBeInTheDocument();
  });

  it('shows a draft ribbon only for an unpublished card', () => {
    const { rerender } = render(<ReportCard card={aishaCard()} />);
    expect(screen.getByText(/Draft: not published/)).toBeInTheDocument();
    rerender(<ReportCard card={aishaCard({ status: 'PUBLISHED' })} />);
    expect(screen.queryByText(/Draft: not published/)).not.toBeInTheDocument();
  });

  it('renders the parent page card: no Admission Number, no draft ribbon (FE-6.1)', () => {
    render(<ReportCard card={aishaPublicCard()} compact />);
    expect(screen.getByText('BELLO Aisha Zainab')).toBeInTheDocument();
    expect(screen.queryByText('Admission Number')).not.toBeInTheDocument();
    expect(screen.queryByText(/Draft: not published/)).not.toBeInTheDocument();
    expect(within(table()).getByRole('row', { name: /Mathematics/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Attendance (days)' })).toBeInTheDocument();
  });

  it('lists every subject when there are many', () => {
    render(<ReportCard card={manySubjectsCard()} />);
    expect(within(table()).getAllByRole('row')).toHaveLength(17);
  });

  it('says "Not ranked" for an incomplete student', () => {
    const card = aishaCard();
    render(
      <ReportCard
        card={{
          ...card,
          summary: { ...card.summary, position: null, complete: false, subjectsComplete: 2 },
        }}
      />,
    );
    expect(screen.getByText('Not ranked')).toBeInTheDocument();
    expect(screen.getByText('2 of 3 subjects complete')).toBeInTheDocument();
  });

  it('leaves out what the school hides by setting', () => {
    render(
      <ReportCard
        card={aishaCard({ show: { position: false, classAverage: false, grade: false } })}
      />,
    );
    expect(screen.queryByText('Position in class')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Position' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Class average' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Grade' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Grades:/)).not.toBeInTheDocument();
  });

  it('renders a card published before the template (no traits, attendance unset)', () => {
    const card = aishaCard();
    render(
      <ReportCard
        card={{
          ...card,
          affective: [],
          attendance: { opened: null, present: null, absent: null },
          signatures: { classTeacher: null, head: { title: 'Head Teacher', image: null } },
        }}
      />,
    );
    expect(screen.queryByRole('region', { name: /Affective domain/ })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Attendance (days)' })).toBeInTheDocument();
  });

  it('shows the student photo beside their details when the card has one (ADR-0023)', () => {
    render(<ReportCard card={aishaCard({ photo: TINY_JPEG })} />);
    const photo = screen.getByRole('img', { name: 'Photo of Aisha Zainab Bello' });
    expect(photo).toHaveAttribute('src', TINY_JPEG);
  });

  it('keeps today’s layout with no photo box when there is none', () => {
    render(<ReportCard card={aishaCard()} />);
    expect(screen.queryByRole('img', { name: /^Photo of/ })).not.toBeInTheDocument();
  });

  it('shows the photo on the parent page card too', () => {
    render(<ReportCard card={{ ...aishaPublicCard(), photo: TINY_JPEG }} compact />);
    expect(screen.getByRole('img', { name: 'Photo of Aisha Zainab Bello' })).toBeInTheDocument();
  });
});
