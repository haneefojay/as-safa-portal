import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import { createSession, createUser, type TestUser } from './utils/fixtures';
import { api, login } from './utils/http';
import { type CompleteClass, createCompleteClass } from './utils/results';
import { resetDatabase } from './utils/reset-database';

interface BroadsheetStudent {
  enrollmentId: string;
  average: number | null;
  position: number | null;
}
interface ReviewStudent {
  enrollmentId: string;
  position: number | null;
}

/**
 * Q30 (Haneef, 5 Dec 2026): a withdrawn student stays on every term where they already have a
 * published report card, so published positions, averages and the broadsheet never change; they
 * are left out of terms not yet published. Republishing does not text their parent.
 */
describe('withdrawn students and published history (Q30)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let cookie: string;
  let termIds: [string, string, string];
  let c: CompleteClass;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    termIds = session.termIds;
    admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
    // Totals 60, 70, 80, 90: Dayo (last) is first.
    c = await createCompleteClass(prisma, {
      sessionId: session.id,
      termId: termIds[0],
      enteredBy: admin,
      size: 4,
      subjects: 1,
      firstNames: ['Amina', 'Bola', 'Chidi', 'Dayo'],
      exams: [30, 40, 50, 60],
    });
  });

  const dayo = () => c.students[3]!;
  const term = (termId = termIds[0]) => `/classes/${c.classId}/terms/${termId}`;
  const publish = (notifyParents: boolean) =>
    api(app, cookie)
      .post(`${term()}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents })
      .expect(200);
  const withdraw = () =>
    api(app, cookie).post(`/students/${dayo().studentId}/deactivate`).expect(200);
  const broadsheet = async (termId?: string) =>
    (
      await api(app, cookie)
        .get(`${term(termId)}/broadsheet`)
        .expect(200)
    ).body as {
      students: BroadsheetStudent[];
      summary: { students: number };
    };
  const review = async (termId?: string) =>
    (
      await api(app, cookie)
        .get(`${term(termId)}/review`)
        .expect(200)
    ).body as {
      students: ReviewStudent[];
    };
  const positions = (rows: { enrollmentId: string; position: number | null }[]) =>
    Object.fromEntries(rows.map((r) => [r.enrollmentId, r.position]));

  it('keeps a withdrawn student on a published term, unchanged', async () => {
    await publish(false);
    const before = await broadsheet();
    expect(positions(before.students)[dayo().enrollmentId]).toBe(1);

    await withdraw();

    const after = await broadsheet();
    expect(after.summary.students).toBe(4);
    expect(after.students).toEqual(before.students);
    expect(positions((await review()).students)).toEqual(positions(before.students));
    await api(app, cookie).get(`/report-cards/${dayo().enrollmentId}/${termIds[0]}`).expect(200);

    // The next term is not published: Dayo is left out of it.
    const next = await review(termIds[1]);
    expect(next.students.map((s) => s.enrollmentId)).not.toContain(dayo().enrollmentId);
    expect(next.students).toHaveLength(3);
  });

  it('keeps them on a republish, without texting their parent', async () => {
    await publish(false);
    await withdraw();
    await api(app, cookie)
      .post(`${term()}/unpublish`)
      .send({ reason: 'A score was entered wrongly.' })
      .expect(200);

    const preview = await api(app, cookie).get(`${term()}/publication/sms-preview`).expect(200);
    expect(JSON.stringify(preview.body)).not.toContain(dayo().enrollmentId);

    await publish(true);
    const publication = await prisma.resultPublication.findFirstOrThrow({
      where: { classId: c.classId, termId: termIds[0] },
    });
    expect(publication.version).toBe(2);
    const snapshots = await prisma.reportCardSnapshot.findMany({
      where: { publicationId: publication.id, version: 2 },
    });
    expect(snapshots.map((s) => s.enrollmentId)).toContain(dayo().enrollmentId);
    expect(snapshots).toHaveLength(4);

    const texted = await prisma.smsLog.findMany({ where: { kind: 'RESULTS_LINK' } });
    expect(texted).toHaveLength(3);
    expect(texted.map((t) => t.enrollmentId)).not.toContain(dayo().enrollmentId);
  });

  it('leaves a student withdrawn before publishing out of that term', async () => {
    await withdraw();
    const sheet = await broadsheet();
    expect(sheet.summary.students).toBe(3);
    expect(sheet.students.map((s) => s.enrollmentId)).not.toContain(dayo().enrollmentId);
    // Chidi now ranks first among the three.
    expect(positions(sheet.students)[c.students[2]!.enrollmentId]).toBe(1);

    await publish(false);
    const snapshots = await prisma.reportCardSnapshot.count({ where: { termId: termIds[0] } });
    expect(snapshots).toBe(3);
  });
});
