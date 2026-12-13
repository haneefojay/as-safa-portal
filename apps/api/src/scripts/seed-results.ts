import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  AFFECTIVE_TRAITS,
  CLASS_LEVELS,
  DEFAULT_GRADE_BANDS,
  SETTING_DEFAULTS,
} from '@asafa/shared';
import { type PrismaClient } from '../generated/prisma/client';
import { HEAD_SIGNATURE_KEY } from '../modules/signatures/signature';
import { SAMPLE_SIGNATURE_PNG_BASE64 } from '../modules/report-cards/render/sample-signatures';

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
          // Attendance and the affective domain (publish needs them): varied, within range.
          daysPresent: term.daysOpened === null ? null : term.daysOpened - (i % 5),
          ...Object.fromEntries(
            AFFECTIVE_TRAITS.map((trait, t) => [trait.key, 5 + ((i * 3 + t * 2) % 6)]),
          ),
          conductById: classTeacher.teacherId,
          conductAt: new Date(),
        })),
      });
    }
    summary.push(`${className} (${mode}, ${rows.length} results)`);
  }
  return summary.length > 0
    ? `Seeded ${term.name} results: ${summary.join(', ')}.`
    : 'Results not seeded: classes missing.';
}

/**
 * Report card signatures (ADR-0021): a made-up sample signature for every class teacher of the
 * current session and for the head, so seeded classes can be published. Files go to
 * STORAGE_DIR like real uploads. Existing signatures are left alone.
 */
export async function seedSignatures(
  prisma: PrismaClient,
  storageDir = process.env.STORAGE_DIR,
): Promise<string> {
  if (!storageDir) return 'STORAGE_DIR not set: signatures not seeded.';
  const root = resolve(storageDir);
  const store = async (variant: 0 | 1): Promise<string> => {
    const key = `private/signatures/${randomUUID()}.png`;
    const path = join(root, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, Buffer.from(SAMPLE_SIGNATURE_PNG_BASE64[variant], 'base64'));
    return key;
  };
  const teachers = await prisma.teacher.findMany({
    where: { signatureKey: null, classTeacherAssignments: { some: { endedAt: null } } },
    select: { id: true },
  });
  for (const [index, teacher] of teachers.entries()) {
    await prisma.teacher.update({
      where: { id: teacher.id },
      data: { signatureKey: await store(index % 2 === 0 ? 0 : 1), signatureUpdatedAt: new Date() },
    });
  }
  const head = await prisma.schoolSetting.findUnique({ where: { key: HEAD_SIGNATURE_KEY } });
  if (!head) {
    await prisma.schoolSetting.create({ data: { key: HEAD_SIGNATURE_KEY, value: await store(1) } });
  }
  return `Seeded signatures for ${teachers.length} class teachers${head ? '' : ' and the head'}.`;
}
