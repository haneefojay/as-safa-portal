import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { aishaCard, aishaPublicCard, manySubjectsCard } from './fixtures';
import { ReportCard } from './report-card';

const table = () => screen.getByRole('table', { name: 'Subjects and scores' });

describe('ReportCard', () => {
  it('prints the school, the term title, the student surname first and ABS', () => {
    render(<ReportCard card={aishaCard()} />);
    expect(screen.getByText('As-Safa Academy')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Report Card: First Term, 2026/2027' }),
    ).toBeInTheDocument();
    expect(screen.getByText('BELLO Aisha Zainab')).toBeInTheDocument();
    const english = within(table()).getByRole('row', { name: /English Language/ });
    expect(within(english).getByText('ABS')).toBeInTheDocument();
    expect(within(english).getByText('59')).toBeInTheDocument();
    expect(screen.getByText('3rd of 9')).toBeInTheDocument();
    expect(screen.getByText('69.00')).toBeInTheDocument();
    expect(screen.getByText('Next term begins:')).toBeInTheDocument();
    expect(screen.getByText('11 Jan 2027')).toBeInTheDocument();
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
    expect(screen.getByText('2 of 3 complete')).toBeInTheDocument();
  });

  it('leaves out what the school hides by setting', () => {
    render(
      <ReportCard
        card={aishaCard({
          show: { position: false, classAverage: false, grade: false, principalComment: false },
        })}
      />,
    );
    expect(screen.queryByText('Position')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Class average' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Grade' })).not.toBeInTheDocument();
    expect(screen.queryByText('Grade key')).not.toBeInTheDocument();
    expect(screen.queryByText('Principal’s comment')).not.toBeInTheDocument();
  });

  it('shows the principal’s comment when the setting is on', () => {
    render(
      <ReportCard
        card={aishaCard({
          comments: { classTeacher: 'Good.', principal: 'Keep it up.' },
          show: { position: true, classAverage: true, grade: true, principalComment: true },
        })}
      />,
    );
    expect(screen.getByText('Keep it up.')).toBeInTheDocument();
  });
});
