import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { PDFParse } from 'pdf-parse';
import { FileStorage } from '../src/infra/file-storage/file-storage.service';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { cachedCardKey } from '../src/modules/report-cards/report-card-pdf.service';
import { createTestApp } from './utils/create-test-app';
import {
  FULL_CONDUCT,
  addClassSubjects,
  createClass,
  createSession,
  createSignedClassTeacher,
  createStudentUser,
  createSubject,
  createUser,
  enroll,
  type TestUser,
} from './utils/fixtures';
import { api, binary, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

async function pdfText(pdf: Buffer): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    return (await parser.getText()).text;
  } finally {
    await parser.destroy();
  }
}

describe('report card PDFs (BE-5.1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let storage: FileStorage;
  let adminCookie: string;
  let meCookie: string;
  let teacherCookie: string;
  let me: TestUser & { studentId: string };
  let ctx: {
    classId: string;
    termId: string;
    secondTermId: string;
    mine: string;
    classmate: string;
  };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    storage = app.get(FileStorage);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    const jss2 = await createClass(prisma, { name: 'JSS2 A', level: 'JSS', sortOrder: 20 });
    await createSignedClassTeacher(prisma, { classId: jss2.id, sessionId: session.id });
    const math = await createSubject(prisma, 'Mathematics');
    const english = await createSubject(prisma, 'English Language');
    await addClassSubjects(prisma, jss2.id, session.id, [math.id, english.id]);
    me = await createStudentUser(prisma, { lastName: 'Adewale' });
    const classmate = await createStudentUser(prisma, { lastName: 'Bello' });
    const mine = await enroll(prisma, {
      studentId: me.studentId,
      sessionId: session.id,
      classId: jss2.id,
    });
    const theirs = await enroll(prisma, {
      studentId: classmate.studentId,
      sessionId: session.id,
      classId: jss2.id,
    });
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    for (const enrollmentId of [mine, theirs]) {
      for (const subjectId of [math.id, english.id]) {
        await prisma.result.create({
          data: {
            enrollmentId,
            subjectId,
            termId: session.termIds[0],
            test1: 15,
            test2: null,
            test2Absent: true,
            exam: enrollmentId === mine ? 50 : 40,
            enteredById: admin.id,
            updatedById: admin.id,
          },
        });
      }
      await prisma.termComment.create({
        data: {
          enrollmentId,
          termId: session.termIds[0],
          classTeacherComment: 'A steady term.',
          classTeacherCommentAt: new Date(),
          ...FULL_CONDUCT,
        },
      });
    }
    adminCookie = await login(app, admin.loginId, admin.password);
    meCookie = await login(app, me.loginId, me.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    ctx = {
      classId: jss2.id,
      termId: session.termIds[0],
      secondTermId: session.termIds[1],
      mine,
      classmate: theirs,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  const publish = () =>
    api(app, adminCookie)
      .post(`/classes/${ctx.classId}/terms/${ctx.termId}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);

  const adminPdf = (enrollmentId: string, termId = ctx.termId, cookie = adminCookie) =>
    api(app, cookie).get(`/report-cards/${enrollmentId}/${termId}/pdf`).buffer(true).parse(binary);

  it('gives Admins an unpublished card with the DRAFT watermark, inline, never cached', async () => {
    const res = await adminPdf(ctx.mine).expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(
      /^inline; filename="Adewale_[A-Za-z]+_First_Term_\d{4}-\d{4}\.pdf"$/,
    );
    expect(res.headers['cache-control']).toBe('private, no-store');
    const text = await pdfText(res.body as Buffer);
    expect(text).toContain('DRAFT, NOT PUBLISHED');
    expect(text).toContain('ADEWALE');
    expect(text).toContain('ABS');
  });

  it('serves the published card without a watermark, from the cache on the second request', async () => {
    await publish();
    const first = await adminPdf(ctx.mine).expect(200);
    expect(await pdfText(first.body as Buffer)).not.toContain('DRAFT');

    const publication = await prisma.resultPublication.findFirstOrThrow({
      where: { classId: ctx.classId, termId: ctx.termId },
    });
    const key = cachedCardKey(
      { publicationId: publication.id, version: publication.version },
      ctx.mine,
      null,
    );
    expect(await storage.exists(key)).toBe(true);

    // Prove the second request reads the cache: replace the cached bytes.
    await storage.put(key, Buffer.from('%PDF-cached'));
    const second = await adminPdf(ctx.mine).expect(200);
    expect((second.body as Buffer).toString()).toBe('%PDF-cached');
    await storage.delete(key);
  });

  it('gives a student their own published PDF and nothing else', async () => {
    const mine = () =>
      api(app, meCookie).get(`/me/results/${ctx.termId}/pdf`).buffer(true).parse(binary);
    await mine().expect(404); // Not published yet.
    await publish();
    const res = await mine().expect(200);
    const text = await pdfText(res.body as Buffer);
    expect(text).toContain('ADEWALE');
    expect(text).not.toContain('BELLO');
    expect(text).not.toContain('DRAFT');

    // Another term, not published → 404; the admin route (any card) → 403 by role.
    await api(app, meCookie).get(`/me/results/${ctx.secondTermId}/pdf`).expect(404);
    await adminPdf(ctx.classmate, ctx.termId, meCookie).expect(403);
  });

  it('refuses teachers, unknown enrollments and bad IDs', async () => {
    await adminPdf(ctx.mine, ctx.termId, teacherCookie).expect(403);
    await adminPdf(randomUUID()).expect(404);
    await api(app, adminCookie).get(`/report-cards/not-a-uuid/${ctx.termId}/pdf`).expect(400);
    await api(app).get(`/report-cards/${ctx.mine}/${ctx.termId}/pdf`).expect(401);
  });

  it('renders a single card in under a second', async () => {
    const started = performance.now();
    await adminPdf(ctx.mine).expect(200);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
