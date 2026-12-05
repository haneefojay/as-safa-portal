import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ids, sessions } from './fixtures';
import { PromotionOverview } from './promotion-overview';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/admin/promotion',
  useSearchParams: () => new URLSearchParams(),
}));

const summary = {
  sessionId: ids.session,
  sessionName: '2026/2027',
  classes: [
    {
      classId: ids.jss1a,
      className: 'JSS1 A',
      classLevel: 'JSS' as const,
      total: 32,
      decided: 28,
      applied: 0,
    },
    {
      classId: ids.jss2a,
      className: 'JSS2 A',
      classLevel: 'JSS' as const,
      total: 30,
      decided: 30,
      applied: 0,
    },
  ],
};

describe('PromotionOverview', () => {
  it('shows progress per class and how many students are left', () => {
    render(<PromotionOverview summary={summary} sessions={sessions} sessionId={ids.session} />);
    expect(screen.getByText('4 of 62 students have no decision yet.')).toBeInTheDocument();
    expect(
      screen.getAllByRole('progressbar', { name: 'Decisions recorded for JSS1 A' })[0],
    ).toHaveAttribute('aria-valuetext', '87%, 28 of 32');
    const link = screen.getAllByRole('link', { name: 'JSS1 A' })[0]!;
    expect(link).toHaveAttribute('href', `/admin/promotion/${ids.jss1a}?sessionId=${ids.session}`);
    const row = link.closest('tr') ?? link.closest('li')!;
    expect(within(row as HTMLElement).getAllByText('In progress').length).toBeGreaterThan(0);
  });

  it('says when every student is decided, and when the rollover is applied', () => {
    const decided = {
      ...summary,
      classes: summary.classes.map((c) => ({ ...c, decided: c.total })),
    };
    const { rerender } = render(
      <PromotionOverview summary={decided} sessions={sessions} sessionId={ids.session} />,
    );
    expect(screen.getByText('Every student has a decision.')).toBeInTheDocument();
    const applied = {
      ...decided,
      classes: decided.classes.map((c) => ({ ...c, applied: c.total })),
    };
    rerender(<PromotionOverview summary={applied} sessions={sessions} sessionId={ids.session} />);
    expect(screen.getByText('The rollover has been applied for 2026/2027.')).toBeInTheDocument();
  });

  it('has an empty state when nobody is enrolled', () => {
    render(
      <PromotionOverview
        summary={{ ...summary, classes: [] }}
        sessions={sessions}
        sessionId={ids.session}
      />,
    );
    expect(screen.getByText('No students are enrolled in 2026/2027.')).toBeInTheDocument();
  });
});
