import type { ClassComments, CommentRow } from '@asafa/shared';

export const cids = {
  class: '11111111-1111-4111-8111-111111111111',
  term: '33333333-3333-4333-8333-333333333333',
  aisha: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  tunde: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
};

function row(partial: Partial<CommentRow> & Pick<CommentRow, 'enrollmentId'>): CommentRow {
  return {
    admissionNumber: 'ASA/2026/001',
    firstName: 'Aisha',
    middleName: null,
    lastName: 'Bello',
    classTeacherComment: null,
    classTeacherCommentAt: null,
    principalComment: null,
    principalCommentAt: null,
    average: 64.25,
    subjects: { complete: 12, total: 14 },
    ...partial,
  };
}

export function jss2Comments(overrides: Partial<ClassComments> = {}): ClassComments {
  return {
    classId: cids.class,
    className: 'JSS2 A',
    term: { id: cids.term, name: 'First Term', sessionName: '2026/2027', isActive: true },
    locked: false,
    lockedReason: null,
    canEdit: true,
    canEditPrincipal: false,
    showPrincipalComment: false,
    completion: { comments: 1, total: 2 },
    rows: [
      row({ enrollmentId: cids.aisha }),
      row({
        enrollmentId: cids.tunde,
        admissionNumber: 'ASA/2026/002',
        firstName: 'Tunde',
        lastName: 'Okafor',
        classTeacherComment: 'A hardworking student.',
        classTeacherCommentAt: '2026-12-04T09:00:00.000Z',
        average: null,
        subjects: { complete: 14, total: 14 },
      }),
    ],
    ...overrides,
  };
}
