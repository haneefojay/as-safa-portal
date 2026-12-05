import type { MyResults } from '@asafa/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResultsList, groupBySession } from './results-list';

const items: MyResults['items'] = [
  {
    termId: '0f6c7a52-5c1e-4b8a-9a43-3e2a1f6d7b01',
    termName: 'First Term',
    sessionName: '2027/2028',
    className: 'JSS3',
    publishedAt: '2027-12-18T10:00:00.000Z',
  },
  {
    termId: '0f6c7a52-5c1e-4b8a-9a43-3e2a1f6d7b02',
    termName: 'Third Term',
    sessionName: '2026/2027',
    className: 'JSS2',
    publishedAt: '2027-07-20T09:30:00.000Z',
  },
  {
    termId: '0f6c7a52-5c1e-4b8a-9a43-3e2a1f6d7b03',
    termName: 'First Term',
    sessionName: '2026/2027',
    className: 'JSS2',
    publishedAt: '2026-12-16T08:00:00.000Z',
  },
];

describe('groupBySession', () => {
  it('groups terms by session and keeps the newest-first order', () => {
    const groups = groupBySession(items);
    expect(groups.map((g) => g.sessionName)).toEqual(['2027/2028', '2026/2027']);
    expect(groups[1]?.items.map((i) => i.termName)).toEqual(['Third Term', 'First Term']);
  });
});

describe('ResultsList', () => {
  it('links each published term to its report card, under its session', () => {
    render(<ResultsList items={items} />);
    const session = screen.getByRole('region', { name: '2026/2027 session' });
    const links = within(session).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[1]).toHaveAttribute('href', `/student/results/${items[2]?.termId}`);
    expect(links[1]).toHaveTextContent('First Term report card');
    expect(links[1]).toHaveTextContent('JSS2 · Published 16 Dec 2026');
  });

  it('says so when nothing is published yet', () => {
    render(<ResultsList items={[]} />);
    expect(screen.getByText('No results yet.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
