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

interface SheetRow {
  enrollmentId: string;
  updatedAt: string | null;
  complete: boolean;
}
interface OverviewItem {
  classId: string;
  className: string;
  status: string;
  readyToPublish: boolean;
}

/**
 * BE-4 exit criteria on the development seed, through the API: teachers fill Primary 4's score
 * sheets, its class teacher writes comments, the Admin sees the class become ready and publishes
 * it, the student sees the report card, and the sheet is then locked. "Publish all ready" then
 * publishes JSS2 (seeded complete).
 */
describe('BE-4 exit flow', () => {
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

  it('works end to end', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const a = api(app, await login(app, admin.loginId, admin.password));
    const term = await prisma.term.findFirstOrThrow({ where: { isActive: true } });
    const primary4 = await prisma.schoolClass.findUniqueOrThrow({ where: { name: 'Primary 4' } });
    const overview = async () =>
      (await a.get(`/terms/${term.id}/results-overview`).expect(200)).body.items as OverviewItem[];
    const statusOf = (items: OverviewItem[], name: string) =>
      items.find((i) => i.className === name);

    let items = await overview();
    expect(statusOf(items, 'JSS2')).toMatchObject({ status: 'READY', readyToPublish: true });
    expect(statusOf(items, 'Primary 4')).toMatchObject({ status: 'IN_PROGRESS' });

    // Each subject teacher fills their Primary 4 sheet (only the missing components).
    const cookies = new Map<string, string>();
    const cookieFor = async (loginId: string) => {
      if (!cookies.has(loginId)) cookies.set(loginId, await login(app, loginId, SEED_PASSWORD));
      return cookies.get(loginId)!;
    };
    const assignments = await prisma.teachingAssignment.findMany({
      where: { classId: primary4.id, sessionId: term.sessionId, endedAt: null },
      include: { teacher: { include: { user: true } } },
    });
    expect(assignments.length).toBeGreaterThan(0);
    for (const assignment of assignments) {
      const t = api(app, await cookieFor(assignment.teacher.user.loginId));
      const query = `classId=${primary4.id}&subjectId=${assignment.subjectId}&termId=${term.id}`;
      const sheet = await t.get(`/score-sheets?${query}`).expect(200);
      const rows = (sheet.body.rows as SheetRow[]).filter((r) => !r.complete);
      if (rows.length === 0) continue;
      const saved = await t
        .put('/score-sheets')
        .send({
          classId: primary4.id,
          subjectId: assignment.subjectId,
          termId: term.id,
          rows: rows.map((r, i) => ({
            enrollmentId: r.enrollmentId,
            test1: 10 + (i % 10),
            test2: 12,
            exam: 30 + i,
            test1Absent: false,
            test2Absent: false,
            examAbsent: false,
            updatedAt: r.updatedAt,
          })),
        })
        .expect(200);
      expect(saved.body.changed).toBe(rows.length);
    }

    // The class teacher writes a comment for every student.
    const classTeacher = await prisma.classTeacherAssignment.findFirstOrThrow({
      where: { classId: primary4.id, sessionId: term.sessionId, endedAt: null },
      include: { teacher: { include: { user: true } } },
    });
    const ct = api(app, await cookieFor(classTeacher.teacher.user.loginId));
    const commentsPath = `/classes/${primary4.id}/terms/${term.id}/comments`;
    const comments = await ct.get(commentsPath).expect(200);
    const bank = (await ct.get('/comment-bank').expect(200)).body.items as string[];
    await ct
      .put(commentsPath)
      .send({
        rows: (comments.body.rows as Array<{ enrollmentId: string }>).map((r, i) => ({
          enrollmentId: r.enrollmentId,
          classTeacherComment: bank[i % bank.length],
        })),
      })
      .expect(200);

    // And attendance and the affective domain (out of 10) for every student.
    const conductPath = `/classes/${primary4.id}/terms/${term.id}/conduct`;
    const conduct = await ct.get(conductPath).expect(200);
    expect(conduct.body.daysOpened).toBe(62);
    await ct
      .put(conductPath)
      .send({
        rows: (conduct.body.rows as Array<{ enrollmentId: string }>).map((r, i) => ({
          enrollmentId: r.enrollmentId,
          daysPresent: 62 - (i % 4),
          punctuality: 8,
          neatness: 7,
          honesty: 9,
          cooperation: 8,
          attentiveness: 7,
          leadership: 6,
        })),
      })
      .expect(200);

    // The Admin sees Primary 4 ready and publishes it.
    items = await overview();
    expect(statusOf(items, 'Primary 4')).toMatchObject({ status: 'READY', readyToPublish: true });
    const published = await a
      .post(`/classes/${primary4.id}/terms/${term.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: true })
      .expect(200);
    const studentCount = await prisma.enrollment.count({
      where: { classId: primary4.id, sessionId: term.sessionId },
    });
    expect(published.body).toMatchObject({
      status: 'PUBLISHED',
      version: 1,
      snapshots: studentCount,
    });

    // A Primary 4 student sees their report card.
    const enrollment = await prisma.enrollment.findFirstOrThrow({
      where: { classId: primary4.id, sessionId: term.sessionId },
      include: { student: true },
    });
    const s = api(app, await login(app, enrollment.student.admissionNumber, SEED_PASSWORD));
    const mine = await s.get('/me/results').expect(200);
    expect(mine.body.items).toEqual([
      expect.objectContaining({ termId: term.id, className: 'Primary 4' }),
    ]);
    const card = await s.get(`/me/results/${term.id}`).expect(200);
    expect(card.body).toMatchObject({
      status: 'PUBLISHED',
      student: { enrollmentId: enrollment.id, admissionNumber: enrollment.student.admissionNumber },
      summary: { complete: true, outOf: studentCount },
    });
    expect(card.body.summary.position).toEqual(expect.any(Number));

    // Published results are locked for the teacher.
    const first = assignments[0]!;
    await api(app, await cookieFor(first.teacher.user.loginId))
      .put('/score-sheets')
      .send({
        classId: primary4.id,
        subjectId: first.subjectId,
        termId: term.id,
        rows: [
          {
            enrollmentId: enrollment.id,
            test1: 1,
            test2: 1,
            exam: 1,
            test1Absent: false,
            test2Absent: false,
            examAbsent: false,
            updatedAt: null,
          },
        ],
      })
      .expect(423);

    // "Publish all ready classes" now publishes JSS2 only.
    const ready = await a
      .post(`/terms/${term.id}/publish-ready`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);
    expect(ready.body.items).toEqual([
      expect.objectContaining({ className: 'JSS2', outcome: 'PUBLISHED', version: 1 }),
    ]);
    items = await overview();
    expect(statusOf(items, 'JSS2')).toMatchObject({ status: 'PUBLISHED' });
  });
});
