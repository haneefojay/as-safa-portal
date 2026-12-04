import {
  isValidSessionName,
  rangesOverlap,
  subjectGroupConflicts,
  subjectGroupsWithNone,
  termDateProblems,
} from './academic.js';

describe('isValidSessionName', () => {
  it.each(['2026/2027', '1999/2000'])('accepts %s', (name) => {
    expect(isValidSessionName(name)).toBe(true);
  });
  it.each(['2026/2028', '2027/2026', '2026-2027', '26/27', '2026/2027 ', ''])(
    'rejects %j',
    (name) => {
      expect(isValidSessionName(name)).toBe(false);
    },
  );
});

describe('rangesOverlap', () => {
  it('treats shared end dates as overlapping (inclusive)', () => {
    expect(
      rangesOverlap(
        { startDate: '2026-09-01', endDate: '2026-12-11' },
        { startDate: '2026-12-11', endDate: '2027-04-01' },
      ),
    ).toBe(true);
    expect(
      rangesOverlap(
        { startDate: '2026-09-01', endDate: '2026-12-10' },
        { startDate: '2026-12-11', endDate: '2027-04-01' },
      ),
    ).toBe(false);
  });
});

describe('termDateProblems', () => {
  const session = { startDate: '2026-09-01', endDate: '2027-07-31' };
  const term = (
    number: number,
    startDate: string | null,
    endDate: string | null,
    nextTermBegins: string | null = null,
  ) => ({ number, startDate, endDate, nextTermBegins });

  it('accepts three ordered terms and missing dates', () => {
    expect(
      termDateProblems(session, [
        term(1, '2026-09-07', '2026-12-11', '2027-01-04'),
        term(2, '2027-01-04', '2027-04-01'),
        term(3, null, null),
      ]),
    ).toEqual([]);
  });

  it('flags overlap, outside the session, reversed dates and next term too early', () => {
    const problems = termDateProblems(session, [
      term(1, '2026-09-07', '2026-12-11', '2026-12-01'),
      term(2, '2026-12-01', '2027-04-01'),
      term(3, '2027-07-01', '2027-08-15'),
    ]);
    expect(problems).toEqual(
      expect.arrayContaining([
        { number: 1, message: 'Next term must begin after this term ends.' },
        { number: 2, message: 'Overlaps First Term.' },
        { number: 3, message: 'Term dates must be inside the session.' },
      ]),
    );
    expect(termDateProblems(session, [term(1, '2026-12-01', '2026-09-07')])).toEqual([
      { number: 1, message: 'The term must start before it ends.' },
    ]);
  });

  it('needs both dates or neither', () => {
    expect(termDateProblems(session, [term(1, '2026-09-07', null)])).toHaveLength(1);
  });
});

describe('subject groups', () => {
  const groups = [
    { id: 'g1', name: 'Agric/Fishery', subjectIds: ['agric', 'fishery'] },
    { id: 'g2', name: 'Lit/CRS', subjectIds: ['lit', 'crs'] },
  ];
  it('finds groups with two chosen subjects', () => {
    expect(subjectGroupConflicts(['agric', 'fishery', 'lit'], groups).map((g) => g.id)).toEqual([
      'g1',
    ]);
    expect(subjectGroupConflicts(['agric', 'lit'], groups)).toEqual([]);
  });
  it('finds groups with none chosen', () => {
    expect(subjectGroupsWithNone(['agric'], groups).map((g) => g.id)).toEqual(['g2']);
  });
});
