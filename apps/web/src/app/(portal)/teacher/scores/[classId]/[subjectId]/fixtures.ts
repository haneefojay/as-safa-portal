import { DEFAULT_GRADE_BANDS, type ScoreSheet, type ScoreSheetRow } from '@asafa/shared';

export const ids = {
  class: '11111111-1111-4111-8111-111111111111',
  subject: '22222222-2222-4222-8222-222222222222',
  term: '33333333-3333-4333-8333-333333333333',
  aisha: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  tunde: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  ngozi: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
};

function row(partial: Partial<ScoreSheetRow> & Pick<ScoreSheetRow, 'enrollmentId'>): ScoreSheetRow {
  return {
    admissionNumber: 'ASA/2026/001',
    firstName: 'Aisha',
    middleName: null,
    lastName: 'Bello',
    test1: null,
    test2: null,
    exam: null,
    test1Absent: false,
    test2Absent: false,
    examAbsent: false,
    total: 0,
    grade: null,
    remark: null,
    complete: false,
    updatedAt: null,
    ...partial,
  };
}

/** Basic Science, JSS2 A: Aisha empty, Tunde partly entered, Ngozi complete. */
export function basicScienceSheet(overrides: Partial<ScoreSheet> = {}): ScoreSheet {
  return {
    classId: ids.class,
    className: 'JSS2 A',
    classLevel: 'JSS',
    subjectId: ids.subject,
    subjectName: 'Basic Science',
    term: { id: ids.term, name: 'First Term', sessionName: '2026/2027', isActive: true },
    locked: false,
    lockedReason: null,
    canEdit: true,
    bands: [...DEFAULT_GRADE_BANDS],
    completion: { complete: 1, total: 3 },
    rows: [
      row({ enrollmentId: ids.aisha }),
      row({
        enrollmentId: ids.tunde,
        admissionNumber: 'ASA/2026/002',
        firstName: 'Tunde',
        lastName: 'Okafor',
        test1: 15,
        total: 15,
        updatedAt: '2026-12-04T09:00:00.000Z',
      }),
      row({
        enrollmentId: ids.ngozi,
        admissionNumber: 'ASA/2026/003',
        firstName: 'Ngozi',
        lastName: 'Eze',
        test1: 18,
        test2Absent: true,
        exam: 50,
        total: 68,
        grade: 'B',
        remark: 'Very Good',
        complete: true,
        updatedAt: '2026-12-04T09:00:00.000Z',
      }),
    ],
    ...overrides,
  };
}

/** What the API sends back for saved rows (recomputed, new updatedAt). */
export function savedRow(base: ScoreSheetRow, scores: Partial<ScoreSheetRow>): ScoreSheetRow {
  return { ...base, ...scores, updatedAt: '2026-12-04T10:00:00.000Z' };
}
