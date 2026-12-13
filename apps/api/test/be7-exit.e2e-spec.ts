import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { hashPassword } from '../src/modules/auth/password-hashing';
import { seedGradeBands, seedResults, seedSignatures } from '../src/scripts/seed-results';
import { seedSchool } from '../src/scripts/seed-school';
import { createTestApp } from './utils/create-test-app';
import { createUser } from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const SEED_PASSWORD = 'seed-password-1';

interface SummaryClass {
  classId: string;
  className: string;
  total: number;
}
interface PromotionStudent {
  enrollmentId: string;
  suggestion: { outcome: 'PROMOTED' | 'GRADUATED'; nextClassId: string | null };
}

/**
 * BE-7 exit criteria on the development seed, through the API: the Admin records every class's
 * outcome from the suggestions (SS3 graduates), rolls 2026/2027 into 2027/2028, and a JSS1
 * student is in JSS2 with their JSS1 results still visible. A JSS2 student (results published)
 * still sees their old report card after moving to JSS3.
 */
describe('BE-7 exit flow', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    await resetDatabase(prisma);
    await redis.client.flushdb();
    await seedSchool(prisma, await hashPassword(SEED_PASSWORD));
    await seedGradeBands(prisma);
    await seedResults(prisma);
    await seedSignatures(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rolls 2026/2027 into 2027/2028 with history intact', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const a = api(app, await login(app, admin.loginId, admin.password));
    const term = await prisma.term.findFirstOrThrow({
      where: { isActive: true },
      include: { session: true },
    });
    const from = term.session;
    expect(from.name).toBe('2026/2027');
    const jss1 = await prisma.schoolClass.findUniqueOrThrow({ where: { name: 'JSS1' } });
    const jss2 = await prisma.schoolClass.findUniqueOrThrow({ where: { name: 'JSS2' } });

    // A JSS1 student with First Term results (the seed has none for JSS1).
    const jss1Student = await prisma.enrollment.findFirstOrThrow({
      where: { classId: jss1.id, sessionId: from.id },
      include: { student: { include: { user: true } } },
      orderBy: { student: { lastName: 'asc' } },
    });
    const jss1Subject = await prisma.classSubject.findFirstOrThrow({
      where: { classId: jss1.id, sessionId: from.id },
      include: { subject: true },
    });
    await prisma.result.create({
      data: {
        enrollmentId: jss1Student.id,
        subjectId: jss1Subject.subjectId,
        termId: term.id,
        test1: 16,
        test2: 14,
        exam: 45,
        enteredById: admin.id,
        updatedById: admin.id,
      },
    });
    // JSS2 is seeded complete: publish it.
    await a
      .post(`/classes/${jss2.id}/terms/${term.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);
    const jss2Student = await prisma.enrollment.findFirstOrThrow({
      where: { classId: jss2.id, sessionId: from.id },
      include: { student: { include: { user: true } } },
    });

    const created = await a
      .post('/sessions')
      .send({ name: '2027/2028', startDate: '2027-09-06', endDate: '2028-07-28' })
      .expect(201);
    const toSessionId = created.body.id as string;

    // Record every class from the suggestions.
    const summary = await a.get(`/sessions/${from.id}/promotion/summary`).expect(200);
    const classes = summary.body.classes as SummaryClass[];
    const total = classes.reduce((n, c) => n + c.total, 0);
    let graduating = 0;
    for (const c of classes) {
      const view = await a.get(`/sessions/${from.id}/promotion?classId=${c.classId}`).expect(200);
      const students = view.body.students as PromotionStudent[];
      const suggestion = students[0]!.suggestion;
      if (suggestion.outcome === 'GRADUATED') {
        expect(c.className).toBe('SS3');
        graduating += students.length;
        await a
          .put(`/sessions/${from.id}/promotion`)
          .send({
            decisions: students.map((s) => ({
              enrollmentId: s.enrollmentId,
              outcome: 'GRADUATED',
            })),
          })
          .expect(200);
      } else {
        await a
          .post(`/sessions/${from.id}/promotion/mark-all`)
          .send({ classId: c.classId, outcome: 'PROMOTED', nextClassId: suggestion.nextClassId })
          .expect(200);
      }
    }
    expect(graduating).toBeGreaterThan(0);

    const preview = await a
      .get(`/sessions/${from.id}/rollover/preview?toSessionId=${toSessionId}`)
      .expect(200);
    expect(preview.body).toMatchObject({ total, decided: total, canApply: true });

    const run = await a
      .post(`/sessions/${from.id}/rollover`)
      .set('Idempotency-Key', randomUUID())
      .send({ toSessionId })
      .expect(200);
    expect(run.body).toMatchObject({
      applied: total,
      enrollmentsCreated: total - graduating,
      graduated: graduating,
    });

    // The JSS1 student is in JSS2 for 2027/2028; their JSS1 result is still there.
    const next = await prisma.enrollment.findUniqueOrThrow({
      where: { studentId_sessionId: { studentId: jss1Student.studentId, sessionId: toSessionId } },
      include: { schoolClass: true },
    });
    expect(next.schoolClass.name).toBe('JSS2');
    const card = await a.get(`/report-cards/${jss1Student.id}/${term.id}`).expect(200);
    expect(JSON.stringify(card.body)).toContain(jss1Subject.subject.name);
    expect(JSON.stringify(card.body)).toContain('JSS1');
    const sheet = await a.get(`/classes/${jss1.id}/terms/${term.id}/review`).expect(200);
    expect(JSON.stringify(sheet.body)).toContain(jss1Student.student.lastName);

    // The JSS2 student (now JSS3) still sees their published JSS2 report card.
    const studentCookie = await login(app, jss2Student.student.user.loginId, SEED_PASSWORD);
    const mine = await api(app, studentCookie).get(`/me/results/${term.id}`).expect(200);
    expect(JSON.stringify(mine.body)).toContain('JSS2');
  });
});
