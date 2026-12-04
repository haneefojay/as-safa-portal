import { describe, expect, it } from 'vitest';
import { editedTermProblem } from './term-dates';

const session = { startDate: '2026-09-01', endDate: '2027-07-31' };
const terms = [
  { number: 1, startDate: '2026-09-07', endDate: '2026-12-18', nextTermBegins: '2027-01-11' },
  { number: 2, startDate: null, endDate: null, nextTermBegins: null },
  { number: 3, startDate: '2027-04-26', endDate: '2027-07-23', nextTermBegins: null },
];

describe('editedTermProblem', () => {
  it('accepts dates inside the session that overlap nothing', () => {
    const edited = {
      number: 2,
      startDate: '2027-01-11',
      endDate: '2027-04-01',
      nextTermBegins: '2027-04-26',
    };
    expect(editedTermProblem(session, terms, edited)).toBeNull();
  });

  it('needs both dates', () => {
    const edited = { number: 2, startDate: '2027-01-11', endDate: null, nextTermBegins: null };
    expect(editedTermProblem(session, terms, edited)).toBe('Enter both the start and end dates.');
  });

  it('keeps the term inside the session', () => {
    const edited = {
      number: 2,
      startDate: '2027-01-11',
      endDate: '2027-08-30',
      nextTermBegins: null,
    };
    expect(editedTermProblem(session, terms, edited)).toBe(
      'Term dates must be inside the session.',
    );
  });

  it('names the term it overlaps, whichever comes first', () => {
    const second = {
      number: 2,
      startDate: '2026-12-01',
      endDate: '2027-04-01',
      nextTermBegins: null,
    };
    expect(editedTermProblem(session, terms, second)).toBe('Overlaps First Term.');
    const first = {
      number: 1,
      startDate: '2026-09-07',
      endDate: '2027-05-01',
      nextTermBegins: null,
    };
    expect(editedTermProblem(session, terms, first)).toBe('Overlaps Third Term.');
  });

  it('wants the next term to begin after this one ends', () => {
    const edited = {
      number: 1,
      startDate: '2026-09-07',
      endDate: '2026-12-18',
      nextTermBegins: '2026-12-01',
    };
    expect(editedTermProblem(session, terms, edited)).toBe(
      'Next term must begin after this term ends.',
    );
  });
});
