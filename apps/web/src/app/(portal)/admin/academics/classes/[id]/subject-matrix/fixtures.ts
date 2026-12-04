import type { SubjectMatrix } from '@asafa/shared';

/** SS1 with a choose-one group (Agricultural Science or Fishery), for tests. */
export const ids = {
  english: '10000000-0000-4000-8000-000000000001',
  maths: '10000000-0000-4000-8000-000000000002',
  agric: '10000000-0000-4000-8000-000000000003',
  chemistry: '10000000-0000-4000-8000-000000000004',
  fishery: '10000000-0000-4000-8000-000000000005',
  group: '20000000-0000-4000-8000-000000000001',
  aisha: '30000000-0000-4000-8000-000000000001',
  tunde: '30000000-0000-4000-8000-000000000002',
  session: '40000000-0000-4000-8000-000000000001',
  ss1: '50000000-0000-4000-8000-000000000001',
} as const;

const subject = (
  subjectId: string,
  name: string,
  sortOrder: number,
  groupId: string | null = null,
) => ({
  subjectId,
  name,
  code: null,
  sortOrder,
  groupId,
});

export function ss1Matrix(): SubjectMatrix {
  return {
    classId: ids.ss1,
    sessionId: ids.session,
    subjects: [
      subject(ids.english, 'English Language', 1),
      subject(ids.maths, 'Mathematics', 2),
      subject(ids.agric, 'Agricultural Science', 3, ids.group),
      subject(ids.chemistry, 'Chemistry', 4),
      subject(ids.fishery, 'Fishery', 5, ids.group),
    ],
    groups: [{ id: ids.group, name: 'Agric/Fishery', subjectIds: [ids.agric, ids.fishery] }],
    rows: [
      {
        enrollmentId: ids.aisha,
        studentId: '60000000-0000-4000-8000-000000000001',
        admissionNumber: 'ASA/2026/031',
        firstName: 'Aisha',
        middleName: null,
        lastName: 'Bello',
        departmentName: 'Science',
        subjectIds: [ids.english, ids.agric],
        previousSubjectIds: [],
        warnings: [],
      },
      {
        enrollmentId: ids.tunde,
        studentId: '60000000-0000-4000-8000-000000000002',
        admissionNumber: 'ASA/2026/032',
        firstName: 'Tunde',
        middleName: null,
        lastName: 'Okafor',
        departmentName: 'Science',
        subjectIds: [],
        previousSubjectIds: [ids.maths, ids.english, ids.fishery],
        warnings: [
          {
            groupId: ids.group,
            groupName: 'Agric/Fishery',
            message: 'No subject chosen from Agric/Fishery.',
          },
        ],
      },
    ],
  };
}
