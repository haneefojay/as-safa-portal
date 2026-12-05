import { type Broadsheet, type BroadsheetDetail, roundHalfUp } from '@asafa/shared';
import { type ClassResults } from '../results/class-results';
import { type ClassRoster, type TermScope } from '../results/results-scope';

export interface BroadsheetInput {
  schoolName: string;
  term: Pick<TermScope, 'id' | 'name' | 'sessionName'>;
  roster: ClassRoster;
  computed: ClassResults;
  detail: BroadsheetDetail;
  published: boolean;
}

/**
 * Pure: the broadsheet from the class computation the report cards use (ADR-0010), so every
 * number matches the cards. Values hidden on report cards by the show settings are shown here.
 */
export function toBroadsheet(input: BroadsheetInput): Broadsheet {
  const { roster, computed, detail } = input;
  const columnTotals = new Map<string, number[]>(roster.subjects.map((s) => [s.subjectId, []]));
  const offeredBy = new Map<string, number>(roster.subjects.map((s) => [s.subjectId, 0]));

  const students = roster.students.map((student) => {
    const result = computed.students.get(student.enrollmentId);
    const bySubject = new Map((result?.subjects ?? []).map((s) => [s.subjectId, s]));
    const cells = roster.subjects.map(({ subjectId }) => {
      const subject = bySubject.get(subjectId);
      if (!subject) return null; // Not offered: an empty cell, not 0.
      offeredBy.set(subjectId, (offeredBy.get(subjectId) ?? 0) + 1);
      if (subject.total !== null) columnTotals.get(subjectId)?.push(subject.total);
      return {
        total: subject.total,
        grade: subject.grade,
        components:
          detail === 'components'
            ? {
                test1: subject.scores.test1,
                test2: subject.scores.test2,
                exam: subject.scores.exam,
              }
            : null,
      };
    });
    return {
      enrollmentId: student.enrollmentId,
      admissionNumber: student.admissionNumber,
      surname: student.lastName,
      otherNames: [student.firstName, student.middleName].filter(Boolean).join(' '),
      cells,
      subjectsOffered: result?.offeredSubjects ?? 0,
      subjectsComplete: result?.completeSubjects ?? 0,
      totalObtained: result?.totalObtained ?? 0,
      average: result?.average ?? null,
      position: result?.position ?? null,
      complete: result?.allComplete ?? false,
    };
  });

  const averages = students.flatMap((s) => (s.average === null ? [] : [s.average]));
  return {
    school: { name: input.schoolName },
    class: { id: roster.classId, name: roster.className, level: roster.level },
    term: { id: input.term.id, name: input.term.name, sessionName: input.term.sessionName },
    detail,
    published: input.published,
    subjects: roster.subjects.map(({ subjectId, name }) => {
      const totals = columnTotals.get(subjectId) ?? [];
      return {
        subjectId,
        name,
        classAverage: computed.subjectAverages.get(subjectId) ?? null,
        highest: totals.length ? Math.max(...totals) : null,
        lowest: totals.length ? Math.min(...totals) : null,
        offeredBy: offeredBy.get(subjectId) ?? 0,
      };
    }),
    students,
    summary: {
      students: students.length,
      ranked: computed.rankedCount,
      classAverage: averages.length
        ? roundHalfUp(averages.reduce((a, b) => a + b, 0) / averages.length, 2)
        : null,
    },
  };
}

/** "BELLO Aisha Oluwaseun" */
export function broadsheetName(student: Broadsheet['students'][number]): string {
  return `${student.surname.toUpperCase()} ${student.otherNames}`.trim();
}

/** "Broadsheet: JSS2 A, First Term 2026/2027" */
export function broadsheetTitle(sheet: Broadsheet): string {
  return `Broadsheet: ${sheet.class.name}, ${sheet.term.name} ${sheet.term.sessionName}`;
}
