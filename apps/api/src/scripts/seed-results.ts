import { CLASS_LEVELS, DEFAULT_GRADE_BANDS, SETTING_DEFAULTS } from '@asafa/shared';
import { type PrismaClient } from '../generated/prisma/client';

/**
 * BE-4 development data: the Q8 default grade bands for every level that has none. Settings
 * need no rows (defaults apply, including the comment bank).
 */
export async function seedGradeBands(prisma: PrismaClient): Promise<string> {
  let levels = 0;
  for (const level of CLASS_LEVELS) {
    if ((await prisma.gradeBand.count({ where: { level } })) > 0) continue;
    await prisma.gradeBand.createMany({
      data: DEFAULT_GRADE_BANDS.map((band, index) => ({ level, ...band, sortOrder: index + 1 })),
    });
    levels += 1;
  }
  return levels > 0
    ? `Seeded default grade bands for ${levels} levels.`
    : 'Grade bands already set.';
}

/** Deterministic, varied scores within the limits (no randomness: re-seeding is repeatable). */
const scoreFor = (student: number, subject: number) => ({
  test1: 8 + ((student * 7 + subject * 3) % 13),
  test2: 7 + ((student * 5 + subject * 11) % 14),
  exam: 22 + ((student * 11 + subject * 5) % 39),
});

/**
 * BE-4 development results in the active term (testing-strategy.md): JSS2 complete with class
 * teacher comments (ready to publish, one ABS), Primary 4 partly entered. Skipped when any
 * result exists. Scores are entered as each subject's assigned teacher; JSS2's unassigned
 * subjects are given to its class teacher first.
 */
export async function seedResults(prisma: PrismaClient): Promise<string> {
  if ((await prisma.result.count()) > 0) return 'Results already seeded.';
  const term = await prisma.term.findFirst({ where: { isActive: true } });
  if (!term) return 'No active term: results not seeded.';
  const bank = SETTING_DEFAULTS['comments.bank'];
  const summary: string[] = [];

  for (const [className, mode] of [
    ['JSS2', 'complete'],
    ['Primary 4', 'partial'],
  ] as const) {
    const schoolClass = await prisma.schoolClass.findUnique({ where: { name: className } });
    if (!schoolClass) continue;
    const scope = { classId: schoolClass.id, sessionId: term.sessionId };
    const [classSubjects, enrollments, assignments, classTeacher] = await Promise.all([
      prisma.classSubject.findMany({ where: scope, orderBy: { sortOrder: 'asc' } }),
      prisma.enrollment.findMany({ where: scope, orderBy: { student: { lastName: 'asc' } } }),
      prisma.teachingAssignment.findMany({
        where: { ...scope, endedAt: null },
        include: { teacher: true },
      }),
      prisma.classTeacherAssignment.findFirst({ where: { ...scope, endedAt: null } }),
    ]);
    const enteredBy = new Map(assignments.map((a) => [a.subjectId, a.teacher.userId]));
    if (mode === 'complete' && classTeacher) {
      // The school seed leaves some subjects unassigned (e.g. French). JSS2 must be complete,
      // so its class teacher takes those subjects before entering scores.
      const teacher = await prisma.teacher.findUniqueOrThrow({
        where: { id: classTeacher.teacherId },
      });
      for (const cs of classSubjects.filter((c) => !enteredBy.has(c.subjectId))) {
        await prisma.teachingAssignment.create({
          data: { ...scope, subjectId: cs.subjectId, teacherId: teacher.id },
        });
        enteredBy.set(cs.subjectId, teacher.userId);
      }
    }
    // Primary 4: the first half of the subjects complete, the next one tests only.
    const fullSubjects =
      mode === 'complete' ? classSubjects.length : Math.floor(classSubjects.length / 2);

    const rows = enrollments.flatMap((enrollment, i) =>
      classSubjects.flatMap((cs, j) => {
        const userId = enteredBy.get(cs.subjectId);
        if (!userId || j > fullSubjects) return [];
        const score = scoreFor(i, j);
        const absent = mode === 'complete' && i === 0 && j === 0;
        return [
          {
            enrollmentId: enrollment.id,
            subjectId: cs.subjectId,
            termId: term.id,
            test1: absent ? null : score.test1,
            test1Absent: absent,
            test2: score.test2,
            exam: j < fullSubjects ? score.exam : null,
            enteredById: userId,
            updatedById: userId,
          },
        ];
      }),
    );
    await prisma.result.createMany({ data: rows });

    if (mode === 'complete' && classTeacher) {
      await prisma.termComment.createMany({
        data: enrollments.map((enrollment, i) => ({
          enrollmentId: enrollment.id,
          termId: term.id,
          classTeacherComment: bank[i % bank.length] ?? 'Good work this term.',
          classTeacherId: classTeacher.teacherId,
          classTeacherCommentAt: new Date(),
        })),
      });
    }
    summary.push(`${className} (${mode}, ${rows.length} results)`);
  }
  return summary.length > 0
    ? `Seeded ${term.name} results: ${summary.join(', ')}.`
    : 'Results not seeded: classes missing.';
}
