import type { ClassConduct, ConductRow } from '@asafa/shared';

export const ids = {
  class: '00000000-0000-4000-8000-000000000101',
  term: '00000000-0000-4000-8000-000000000102',
  aisha: '00000000-0000-4000-8000-000000000103',
  tunde: '00000000-0000-4000-8000-000000000104',
};

const EMPTY = {
  punctuality: null,
  neatness: null,
  honesty: null,
  cooperation: null,
  attentiveness: null,
  leadership: null,
};

export function conductRow(overrides: Partial<ConductRow> = {}): ConductRow {
  return {
    enrollmentId: ids.aisha,
    admissionNumber: 'ASA/2026/001',
    firstName: 'Aisha',
    middleName: null,
    lastName: 'Bello',
    daysPresent: null,
    ...EMPTY,
    conductAt: null,
    complete: false,
    ...overrides,
  };
}

/** JSS2 A, First Term, school opened 62 days: Aisha not started, Tunde complete. */
export function jss2Conduct(overrides: Partial<ClassConduct> = {}): ClassConduct {
  return {
    classId: ids.class,
    className: 'JSS2 A',
    term: { id: ids.term, name: 'First Term', sessionName: '2026/2027', isActive: true },
    daysOpened: 62,
    locked: false,
    lockedReason: null,
    canEdit: true,
    completion: { complete: 1, total: 2 },
    rows: [
      conductRow(),
      conductRow({
        enrollmentId: ids.tunde,
        admissionNumber: 'ASA/2026/002',
        firstName: 'Tunde',
        lastName: 'Okafor',
        daysPresent: 60,
        punctuality: 8,
        neatness: 7,
        honesty: 9,
        cooperation: 8,
        attentiveness: 7,
        leadership: 6,
        conductAt: '2026-12-04T09:00:00.000Z',
        complete: true,
      }),
    ],
    ...overrides,
  };
}
