import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuditDiff } from './audit-diff';

describe('AuditDiff', () => {
  it('reads a score.changed entry as before → after per component', () => {
    const { container } = render(
      <AuditDiff
        entry={{
          action: 'score.changed',
          before: { test1: 12, test2: 15, exam: 40 },
          after: { test1: 14, test2: 15, exam: 'ABS' },
        }}
      />,
    );
    const lines = [...container.querySelectorAll('dl > div')].map((line) => line.textContent);
    expect(lines).toEqual([
      'Test 1:12→ changed to 14',
      'Test 2:15 (no change)',
      'Exam:40→ changed to ABS',
    ]);
  });

  it('says so when an entry recorded no values', () => {
    render(<AuditDiff entry={{ action: 'user.password.reset', before: null, after: null }} />);
    expect(screen.getByText('No details recorded')).toBeInTheDocument();
  });
});
