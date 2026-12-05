import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { JobQueue } from '../src/infra/queue/job-queue.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { SmsService } from '../src/modules/sms/sms.service';
import { createTestApp } from './utils/create-test-app';
import { createSession, createUser, type TestUser } from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';
import { type CompleteClass, createCompleteClass } from './utils/results';

const LINK = /http:\/\/localhost:3000\/r\/([0-9A-Za-z]{22})$/;

describe('publishing texts parents (BE-6.3, ADR-0020)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let adminCookie: string;
  let teacherCookie: string;
  let sessionId: string;
  let termId: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    sessionId = session.id;
    termId = session.termIds[0];
    admin = await createUser(prisma, { role: 'ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    adminCookie = await login(app, admin.loginId, admin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
  });

  /** Exams 30, 40, 50, 60 (totals 60, 70, 80, 90): positions 4, 3, 2, 1, in roster order. */
  const fourStudents = () =>
    createCompleteClass(prisma, {
      sessionId,
      termId,
      enteredBy: admin,
      size: 4,
      subjects: 1,
      firstNames: ['Amina', 'Bola', 'Chidi', 'Dayo'],
      exams: [30, 40, 50, 60],
    });

  const base = (c: CompleteClass) => `/classes/${c.classId}/terms/${termId}`;
  const publish = (c: CompleteClass, notifyParents: boolean, key = randomUUID()) =>
    api(app, adminCookie)
      .post(`${base(c)}/publish`)
      .set('Idempotency-Key', key)
      .send({ notifyParents });
  const unpublish = (c: CompleteClass) =>
    api(app, adminCookie)
      .post(`${base(c)}/unpublish`)
      .send({ reason: 'A score was entered wrongly.' })
      .expect(200);
  const preview = (c: CompleteClass) =>
    api(app, adminCookie).get(`${base(c)}/publication/sms-preview`);
  const setExam = (enrollmentId: string, exam: number) =>
    prisma.result.updateMany({ where: { enrollmentId }, data: { exam } });
  const setSetting = (key: string, value: unknown) =>
    prisma.schoolSetting.upsert({
      where: { key },
      create: { key, value: value as never },
      update: { value: value as never },
    });
  const rows = (version?: number) =>
    prisma.smsLog.findMany({
      where: version ? { dedupeKey: { contains: `:${version}:` } } : {},
      orderBy: { createdAt: 'asc' },
    });
  const tokenOf = (message: string) => LINK.exec(message)?.[1];
  const open = (token: string) =>
    request(app.getHttpServer()).get(`/api/v1/public/results/${token}`);
  const textFor = async (enrollmentId: string, version: number) =>
    (await rows(version)).find((r) => r.enrollmentId === enrollmentId);

  it('a first publish texts every student, links and texts in the same transaction', async () => {
    const c = await createCompleteClass(prisma, {
      sessionId,
      termId,
      enteredBy: admin,
      size: 30,
      name: 'JSS2 A',
    });
    const before = await preview(c).expect(200);
    expect(before.body).toMatchObject({
      recipients: 30,
      updated: 0,
      firstTime: 30,
      changedStudents: [],
      skipped: [],
      encoding: 'GSM7',
      segments: 1,
      estimatedUnits: 30,
      warnings: [],
    });
    expect(before.body.sampleMessage).toMatch(
      /^Kid\d+'s First Term results are ready: http:\/\/localhost:3000\/r\/[0-9A-Za-z]{22}$/,
    );

    const res = await publish(c, true).expect(200);
    expect(res.body.sms).toEqual({
      pending: 30,
      sent: 0,
      delivered: 0,
      failed: 0,
      undeliverable: 0,
      skipped: 0,
    });
    expect(await prisma.parentLink.count({ where: { revokedAt: null } })).toBe(30);
    const texts = await rows();
    expect(texts).toHaveLength(30);
    const publicationId = texts[0]!.sourceId;
    for (const text of texts) {
      expect(text).toMatchObject({ kind: 'RESULTS_LINK', segments: 1, status: 'QUEUED' });
      expect(text.dedupeKey).toBe(`results:${publicationId}:1:${text.enrollmentId}`);
    }
    // Each text is to that student's parent, with a link to that student's card.
    const student = c.students[7]!;
    const text = texts.find((t) => t.enrollmentId === student.enrollmentId)!;
    expect(text.phone).toBe(student.parentPhone);
    expect(text.message).toMatch(/^Kid7's First Term results are ready: /);
    const card = await open(tokenOf(text.message)!).expect(200);
    expect(card.body.student).toEqual({ surname: student.lastName, otherNames: 'Kid7' });

    const counts = await app.get(JobQueue).queue('sms').getJobCounts('waiting', 'prioritized');
    expect((counts.waiting ?? 0) + (counts.prioritized ?? 0)).toBe(30);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'results.published' },
    });
    expect(audit.meta).toMatchObject({
      notifyParents: true,
      firstTime: 30,
      updated: 0,
      positionOnly: 0,
    });
    expect(JSON.stringify(audit)).not.toContain(student.parentPhone);
  });

  it('writes nothing if the transaction fails after the links were created', async () => {
    const c = await fourStudents();
    jest
      .spyOn(app.get(SmsService), 'createOutboxRows')
      .mockRejectedValueOnce(new Error('Simulated failure after links'));
    await publish(c, true).expect(500);
    expect(await prisma.parentLink.count()).toBe(0);
    expect(await prisma.smsLog.count()).toBe(0);
    expect(await prisma.reportCardSnapshot.count()).toBe(0);
    const publication = await api(app, adminCookie)
      .get(`${base(c)}/publication`)
      .expect(200);
    expect(publication.body).toMatchObject({
      id: null,
      status: 'UNPUBLISHED',
      version: 0,
      sms: null,
    });
    // The failure is not stored as the idempotent response: a new attempt publishes.
    await publish(c, true).expect(200);
    expect(await prisma.smsLog.count()).toBe(4);
  });

  it('notifyParents false writes no texts and no links', async () => {
    const c = await fourStudents();
    const res = await publish(c, false).expect(200);
    expect(res.body.sms).toMatchObject({ pending: 0, sent: 0 });
    expect(await prisma.smsLog.count()).toBe(0);
    expect(await prisma.parentLink.count()).toBe(0);
  });

  describe('republishing', () => {
    let c: CompleteClass;
    let v1: Map<string, string>;

    beforeEach(async () => {
      c = await fourStudents();
      await publish(c, true).expect(200);
      v1 = new Map((await rows(1)).map((r) => [r.enrollmentId!, tokenOf(r.message)!]));
      await unpublish(c);
    });

    it('texts the corrected student and those whose position moved, nobody else', async () => {
      const [amina, bola, chidi, dayo] = c.students;
      // Bola 40 → 55: now 2nd, Chidi drops to 3rd. Amina and Dayo keep their places (class
      // averages change for everyone, which does not count).
      await setExam(bola!.enrollmentId, 55);

      const before = await preview(c).expect(200);
      expect(before.body).toMatchObject({
        recipients: 2,
        updated: 2,
        firstTime: 0,
        changedStudents: [
          { enrollmentId: bola!.enrollmentId, name: `${bola!.lastName} Bola`, reason: 'RESULTS' },
          {
            enrollmentId: chidi!.enrollmentId,
            name: `${chidi!.lastName} Chidi`,
            reason: 'POSITION',
          },
        ],
        estimatedUnits: 2,
        warnings: [],
      });
      expect(before.body.sampleMessage).toMatch(/^\w+'s First Term results have been updated: /);

      await publish(c, true).expect(200);
      const v2 = await rows(2);
      expect(v2.map((r) => r.enrollmentId).sort()).toEqual(
        [bola!.enrollmentId, chidi!.enrollmentId].sort(),
      );
      for (const text of v2) {
        expect(text.message).toMatch(/^(Bola|Chidi)'s First Term results have been updated: /);
      }

      // Links rotate only for the students texted.
      await open(v1.get(bola!.enrollmentId)!).expect(404);
      await open(v1.get(chidi!.enrollmentId)!).expect(404);
      await open(tokenOf((await textFor(bola!.enrollmentId, 2))!.message)!).expect(200);
      for (const s of [amina!, dayo!]) {
        const card = await open(v1.get(s.enrollmentId)!).expect(200);
        // The old link shows the new version.
        expect(card.body.subjects[0].classAverage).toBe(78.75); // (60 + 85 + 80 + 90) / 4
      }

      const audit = await prisma.auditLog.findMany({
        where: { action: 'results.published' },
        orderBy: { at: 'asc' },
      });
      expect(audit[1]!.meta).toMatchObject({ updated: 1, positionOnly: 1, firstTime: 0 });
      const publication = await api(app, adminCookie)
        .get(`${base(c)}/publication`)
        .expect(200);
      expect(publication.body.sms).toMatchObject({ pending: 2 });
      // FE-6.2: the publication id is the SMS log's sourceId for these texts.
      const logs = await api(app, adminCookie)
        .get(`/sms-logs?kind=RESULTS_LINK&sourceId=${publication.body.id}`)
        .expect(200);
      expect(logs.body.total).toBeGreaterThanOrEqual(2);
      // …and each row says where to open the student's results to resend the link.
      expect(logs.body.items[0]).toMatchObject({ classId: c.classId, termId });
      expect(logs.body.items[0].enrollmentId).toEqual(expect.any(String));
    });

    it('a correction that moves no position texts only that student', async () => {
      await setExam(c.students[1]!.enrollmentId, 45);
      await publish(c, true).expect(200);
      expect((await rows(2)).map((r) => r.enrollmentId)).toEqual([c.students[1]!.enrollmentId]);
    });

    it('with positions hidden, a position move texts nobody', async () => {
      await setSetting('reportCard.showPosition', false);
      // Republish once with positions hidden, so both versions compared have no position.
      await publish(c, false).expect(200);
      await unpublish(c);
      await setExam(c.students[1]!.enrollmentId, 55);
      const res = await preview(c).expect(200);
      expect(res.body.changedStudents).toEqual([
        expect.objectContaining({ enrollmentId: c.students[1]!.enrollmentId, reason: 'RESULTS' }),
      ]);
      await publish(c, true).expect(200);
      expect((await rows(3)).map((r) => r.enrollmentId)).toEqual([c.students[1]!.enrollmentId]);
    });

    it('a student added since the last version gets the "ready" text', async () => {
      const added = await createCompleteClass(prisma, {
        sessionId,
        termId,
        enteredBy: admin,
        size: 1,
        subjects: 1,
        firstNames: ['Ese'],
        exams: [20],
      });
      // Move Ese into this class, with a score for this class's subject; last place, so nobody
      // else moves.
      const ese = added.students[0]!;
      await prisma.result.deleteMany({ where: { enrollmentId: ese.enrollmentId } });
      await prisma.enrollment.update({
        where: { id: ese.enrollmentId },
        data: { classId: c.classId },
      });
      await prisma.result.create({
        data: {
          enrollmentId: ese.enrollmentId,
          subjectId: c.subjectIds[0]!,
          termId,
          test1: 10,
          test2: 10,
          exam: 20,
          enteredById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await preview(c).expect(200);
      expect(res.body).toMatchObject({ recipients: 1, updated: 0, firstTime: 1 });
      await publish(c, true).expect(200);
      const v2 = await rows(2);
      expect(v2).toHaveLength(1);
      expect(v2[0]!.enrollmentId).toBe(ese.enrollmentId);
      expect(v2[0]!.message).toMatch(/^Ese's First Term results are ready: /);
      const audit = await prisma.auditLog.findMany({
        where: { action: 'results.published' },
        orderBy: { at: 'asc' },
      });
      expect(audit[1]!.meta).toMatchObject({ updated: 0, positionOnly: 0, firstTime: 1 });
    });

    it('nothing changed: sends nothing, and the preview says so', async () => {
      const res = await preview(c).expect(200);
      expect(res.body).toMatchObject({
        recipients: 0,
        updated: 0,
        firstTime: 0,
        estimatedUnits: 0,
        warnings: [],
      });
      await publish(c, true).expect(200);
      expect(await rows(2)).toHaveLength(0);
      for (const token of v1.values()) await open(token).expect(200);
    });

    it('notifyParents false sends nothing even when results changed', async () => {
      await setExam(c.students[1]!.enrollmentId, 55);
      await publish(c, false).expect(200);
      expect(await prisma.smsLog.count()).toBe(4);
      for (const token of v1.values()) await open(token).expect(200);
      // Those students are still owed a text: the next notifying publish compares with v2.
    });
  });

  it('a class first published without texts gets "ready" texts on its next notifying publish', async () => {
    const c = await fourStudents();
    await publish(c, false).expect(200);
    await unpublish(c);
    const res = await preview(c).expect(200);
    expect(res.body).toMatchObject({ recipients: 4, firstTime: 4, updated: 0 });
    await publish(c, true).expect(200);
    const texts = await rows(2);
    expect(texts).toHaveLength(4);
    expect(texts.every((t) => t.message.includes('results are ready'))).toBe(true);
  });

  it('a retried publish (same Idempotency-Key) sends nothing new', async () => {
    const c = await fourStudents();
    const key = randomUUID();
    const first = await publish(c, true, key).expect(200);
    const again = await publish(c, true, key).expect(200);
    expect(again.body).toEqual(first.body);
    expect(await prisma.smsLog.count()).toBe(4);
    expect(await prisma.parentLink.count()).toBe(4);
  });

  it('skips students without a valid parent phone and reports them', async () => {
    const c = await fourStudents();
    await prisma.student.update({
      where: { id: c.students[2]!.studentId },
      data: { parentPhone: '+441234567890' },
    });
    const res = await preview(c).expect(200);
    expect(res.body).toMatchObject({
      recipients: 3,
      skipped: [
        { enrollmentId: c.students[2]!.enrollmentId, name: `${c.students[2]!.lastName} Chidi` },
      ],
    });
    expect(res.body.warnings).toEqual([
      '1 student(s) have no valid parent phone number and will not be texted.',
    ]);
    const published = await publish(c, true).expect(200);
    expect(published.body.sms).toMatchObject({ pending: 3, skipped: 1 });
    expect(await prisma.smsLog.count()).toBe(3);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'results.published' },
    });
    expect(audit.meta).toMatchObject({ firstTime: 3, smsSkipped: 1 });
  });

  it('warns when the template makes a text longer than one SMS', async () => {
    const c = await fourStudents();
    await setSetting(
      'sms.resultsTemplate',
      `Dear parent, ${'this is a very long message about the results of your child. '.repeat(2)}{firstName}'s {term} results: {link}`,
    );
    const res = await preview(c).expect(200);
    expect(res.body.segments).toBe(2);
    expect(res.body.estimatedUnits).toBe(8);
    expect(res.body.warnings).toHaveLength(1);
    expect(res.body.warnings[0]).toMatch(
      /^The results text is \d+ characters, so some parents' texts use 2 SMS units/,
    );
  });

  it('publish-ready texts the parents of each class it publishes', async () => {
    await fourStudents();
    await fourStudents();
    const res = await api(app, adminCookie)
      .post(`/terms/${termId}/publish-ready`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: true })
      .expect(200);
    const items = res.body.items as { outcome: string }[];
    expect(items.map((i) => i.outcome)).toEqual(['PUBLISHED', 'PUBLISHED']);
    const texts = await rows();
    expect(texts).toHaveLength(8);
    expect(new Set(texts.map((t) => t.sourceId)).size).toBe(2);
    expect(texts.every((t) => t.status === 'QUEUED')).toBe(true);
  });

  it('the preview is for Admins, and 404 for an unknown class', async () => {
    const c = await fourStudents();
    await api(app, teacherCookie)
      .get(`${base(c)}/publication/sms-preview`)
      .expect(403);
    await api(app, adminCookie)
      .get(`/classes/${randomUUID()}/terms/${termId}/publication/sms-preview`)
      .expect(404);
  });
});
