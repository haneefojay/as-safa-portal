import type {
  PromotionClass,
  PromotionStudent,
  RolloverPreview,
  SchoolClass,
  SessionSummary,
} from '@asafa/shared';

/** FE-7 test fixtures: realistic names and classes, no real students. */
export const ids = {
  session: '6f1b4a52-0d6e-4f0b-9a8e-1c2d3e4f5a01',
  nextSession: '6f1b4a52-0d6e-4f0b-9a8e-1c2d3e4f5a02',
  jss1a: '0b9c8d7e-1111-4a2b-8c3d-000000000001',
  jss2a: '0b9c8d7e-1111-4a2b-8c3d-000000000002',
  jss2b: '0b9c8d7e-1111-4a2b-8c3d-000000000003',
  ss1a: '0b9c8d7e-1111-4a2b-8c3d-000000000004',
  ss3a: '0b9c8d7e-1111-4a2b-8c3d-000000000005',
  aisha: 'a1a1a1a1-2222-4b3c-8d4e-000000000001',
  tunde: 'a1a1a1a1-2222-4b3c-8d4e-000000000002',
  chiamaka: 'a1a1a1a1-2222-4b3c-8d4e-000000000003',
};

function student(
  enrollmentId: string,
  firstName: string,
  lastName: string,
  admissionNumber: string,
  extra: Partial<PromotionStudent> = {},
): PromotionStudent {
  return {
    enrollmentId,
    studentId: enrollmentId.replace('a1a1a1a1', 'b2b2b2b2'),
    studentNumber: `S-${admissionNumber.slice(-3)}`,
    admissionNumber,
    firstName,
    middleName: null,
    lastName,
    departmentId: null,
    departmentName: null,
    thirdTermAverage: 64.5,
    suggestion: { outcome: 'PROMOTED', nextClassId: ids.jss2a, nextClassName: 'JSS2 A' },
    decision: null,
    ...extra,
  };
}

/** JSS1 A: Aisha undecided, Tunde promoted (saved), Chiamaka applied by an earlier rollover. */
export function jss1a(): PromotionClass {
  return {
    sessionId: ids.session,
    sessionName: '2026/2027',
    classId: ids.jss1a,
    className: 'JSS1 A',
    classLevel: 'JSS',
    total: 3,
    decided: 2,
    applied: 1,
    students: [
      student(ids.aisha, 'Aisha', 'Bello', 'ASA/2026/001', { thirdTermAverage: null }),
      student(ids.tunde, 'Tunde', 'Okafor', 'ASA/2026/002', {
        decision: {
          outcome: 'PROMOTED',
          nextClassId: ids.jss2a,
          nextClassName: 'JSS2 A',
          decidedAt: '2027-07-20T09:00:00.000Z',
          appliedAt: null,
        },
      }),
      student(ids.chiamaka, 'Chiamaka', 'Eze', 'ASA/2026/003', {
        decision: {
          outcome: 'REPEATED',
          nextClassId: ids.jss1a,
          nextClassName: 'JSS1 A',
          decidedAt: '2027-07-20T09:00:00.000Z',
          appliedAt: '2027-07-25T09:00:00.000Z',
        },
      }),
    ],
  };
}

/** SS3 A: the last class, so the suggestion is Graduated. */
export function ss3a(): PromotionClass {
  const graduate = {
    suggestion: { outcome: 'GRADUATED' as const, nextClassId: null, nextClassName: null },
  };
  return {
    sessionId: ids.session,
    sessionName: '2026/2027',
    classId: ids.ss3a,
    className: 'SS3 A',
    classLevel: 'SSS',
    total: 2,
    decided: 0,
    applied: 0,
    students: [
      student(ids.aisha, 'Aisha', 'Bello', 'ASA/2021/001', graduate),
      student(ids.tunde, 'Tunde', 'Okafor', 'ASA/2021/002', graduate),
    ],
  };
}

export const classOptions = [
  { id: ids.jss1a, name: 'JSS1 A' },
  { id: ids.jss2a, name: 'JSS2 A' },
  { id: ids.jss2b, name: 'JSS2 B' },
];

export const schoolClasses: SchoolClass[] = [
  { id: ids.jss1a, name: 'JSS1 A', level: 'JSS', sortOrder: 70, isActive: true },
  { id: ids.jss2a, name: 'JSS2 A', level: 'JSS', sortOrder: 80, isActive: true },
  { id: ids.ss1a, name: 'SS1 A', level: 'SSS', sortOrder: 100, isActive: true },
];

export const sessions: SessionSummary[] = [
  {
    id: ids.nextSession,
    name: '2027/2028',
    startDate: '2027-09-13',
    endDate: '2028-07-21',
    status: 'UPCOMING',
  },
  {
    id: ids.session,
    name: '2026/2027',
    startDate: '2026-09-14',
    endDate: '2027-07-23',
    status: 'CURRENT',
  },
];

export function preview(overrides: Partial<RolloverPreview> = {}): RolloverPreview {
  return {
    fromSessionId: ids.session,
    fromSessionName: '2026/2027',
    toSessionId: ids.nextSession,
    toSessionName: '2027/2028',
    total: 40,
    decided: 40,
    alreadyApplied: 0,
    nextClasses: [
      { classId: ids.jss2a, className: 'JSS2 A', promoted: 30, repeated: 0, total: 30 },
      { classId: ids.jss1a, className: 'JSS1 A', promoted: 0, repeated: 2, total: 2 },
    ],
    graduated: 6,
    withdrawn: 2,
    needsDepartment: 0,
    missing: [],
    conflicts: [],
    canApply: true,
    ...overrides,
  };
}
