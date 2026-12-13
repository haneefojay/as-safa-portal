import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import { PDFParse } from 'pdf-parse';
import { FileStorage } from '../src/infra/file-storage/file-storage.service';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { JobQueue } from '../src/infra/queue/job-queue.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { bulkReportCardsKey } from '../src/modules/report-cards/bulk-report-cards';
import { WorkerModule } from '../src/worker/worker.module';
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
} from './utils/fixtures';
import { api, binary, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const CLASS_SIZE = 40;

async function pdfInfo(pdf: Buffer): Promise<{ pages: number; pageTexts: string[]; text: string }> {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    const result = await parser.getText();
    return { pages: result.total, pageTexts: result.pages.map((p) => p.text), text: result.text };
  } finally {
    await parser.destroy();
  }
}

describe('whole-class report card PDF job (BE-5.2)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let worker: TestingModule;
  let adminCookie: string;
  let otherAdminCookie: string;
  let teacherCookie: string;
  let ctx: { classId: string; emptyClassId: string; termId: string };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    await resetDatabase(prisma);
    await redis.client.flushdb();

    const session = await createSession(prisma, { current: true });
    const jss2 = await createClass(prisma, { name: 'JSS2 A', level: 'JSS', sortOrder: 20 });
    await createSignedClassTeacher(prisma, { classId: jss2.id, sessionId: session.id });
    const empty = await createClass(prisma, { name: 'JSS3 A', level: 'JSS', sortOrder: 30 });
    const subjects = await Promise.all(
      ['Mathematics', 'English Language', 'Basic Science'].map((name) =>
        createSubject(prisma, name),
      ),
    );
    await addClassSubjects(
      prisma,
      jss2.id,
      session.id,
      subjects.map((s) => s.id),
    );
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const termId = session.termIds[0];
    for (let i = 0; i < CLASS_SIZE; i += 1) {
      const student = await createStudentUser(prisma, {
        lastName: `Student${String(i).padStart(2, '0')}`,
      });
      const enrollmentId = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: session.id,
        classId: jss2.id,
      });
      await prisma.result.createMany({
        data: subjects.map((s) => ({
          enrollmentId,
          subjectId: s.id,
          termId,
          test1: 10 + (i % 10),
          test2: 12,
          exam: 30 + (i % 30),
          enteredById: admin.id,
          updatedById: admin.id,
        })),
      });
      await prisma.termComment.create({
        data: {
          enrollmentId,
          termId,
          classTeacherComment: 'A steady term.',
          classTeacherCommentAt: new Date(),
          ...FULL_CONDUCT,
        },
      });
    }
    const otherAdmin = await createUser(prisma, { role: 'ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    adminCookie = await login(app, admin.loginId, admin.password);
    otherAdminCookie = await login(app, otherAdmin.loginId, otherAdmin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    ctx = { classId: jss2.id, emptyClassId: empty.id, termId };

    // The real worker process's module, in this process: proves its wiring and runs the jobs.
    worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    await worker.init();
  }, 120_000);

  afterAll(async () => {
    await worker.close();
    await app.close();
  });

  const start = (classId = ctx.classId, cookie = adminCookie) =>
    api(app, cookie).post(`/classes/${classId}/terms/${ctx.termId}/report-cards/bulk-pdf`);

  async function waitForJob(
    jobId: string,
  ): Promise<{ states: string[]; body: Record<string, unknown> }> {
    const states: string[] = [];
    const deadline = Date.now() + 30_000;
    for (;;) {
      const res = await api(app, adminCookie).get(`/jobs/${jobId}`).expect(200);
      const body = res.body as { state: string };
      states.push(body.state);
      if (body.state === 'completed' || body.state === 'failed') {
        return { states, body: res.body as Record<string, unknown> };
      }
      if (Date.now() > deadline) throw new Error(`Job ${jobId} still ${body.state}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  const download = (jobId: string, cookie = adminCookie) =>
    api(app, cookie).get(`/jobs/${jobId}/download`).buffer(true).parse(binary);

  it(`prints a ${CLASS_SIZE}-student class as one PDF, a page each, in under 30 s`, async () => {
    const started = performance.now();
    const res = await start().expect(202);
    const { jobId } = res.body as { jobId: string };
    expect(jobId).toMatch(/^[0-9a-f-]{36}$/);

    const { body } = await waitForJob(jobId);
    expect(body).toEqual({
      jobId,
      state: 'completed',
      progress: { done: CLASS_SIZE, total: CLASS_SIZE },
      downloadUrl: `/api/v1/jobs/${jobId}/download`,
    });
    expect(performance.now() - started).toBeLessThan(30_000);

    const file = await download(jobId).expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toMatch(
      /^attachment; filename="JSS2_A_First_Term_\d{4}-\d{4}_report_cards\.pdf"$/,
    );
    const pdf = await pdfInfo(file.body as Buffer);
    expect(pdf.pages).toBe(CLASS_SIZE);
    expect(pdf.pageTexts[0]).toContain('STUDENT00');
    expect(pdf.pageTexts[CLASS_SIZE - 1]).toContain(`STUDENT${CLASS_SIZE - 1}`);
    expect(pdf.text).toContain('DRAFT, NOT PUBLISHED'); // Not published yet.

    const audit = await prisma.auditLog.findMany({ where: { action: 'export.downloaded' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entityType: 'SchoolClass', entityId: ctx.classId });
    expect(audit[0]?.meta).toEqual({
      export: 'report-cards',
      termId: ctx.termId,
      count: CLASS_SIZE,
    });
  });

  it('reports progress while running', async () => {
    const { jobId } = (await start().expect(202)).body as { jobId: string };
    const seen = new Set<number>();
    for (;;) {
      const res = await api(app, adminCookie).get(`/jobs/${jobId}`).expect(200);
      const body = res.body as { state: string; progress: { done: number; total: number } };
      expect(body.progress.total).toBe(CLASS_SIZE);
      seen.add(body.progress.done);
      if (body.state === 'completed') break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(seen.has(CLASS_SIZE)).toBe(true);
    // Updates happen only at 0, every 10 students and at the end.
    for (const done of seen) expect(done % 10 === 0 || done === CLASS_SIZE).toBe(true);
  });

  it('prints published cards without the watermark', async () => {
    await api(app, adminCookie)
      .post(`/classes/${ctx.classId}/terms/${ctx.termId}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);
    const { jobId } = (await start().expect(202)).body as { jobId: string };
    await waitForJob(jobId);
    const pdf = await pdfInfo((await download(jobId).expect(200)).body as Buffer);
    expect(pdf.pages).toBe(CLASS_SIZE);
    expect(pdf.text).not.toContain('DRAFT');
  });

  it('hides a job from everyone but the Admin who started it', async () => {
    const { jobId } = (await start().expect(202)).body as { jobId: string };
    await waitForJob(jobId);
    await api(app, otherAdminCookie).get(`/jobs/${jobId}`).expect(404);
    await download(jobId, otherAdminCookie).expect(404);
    await api(app, teacherCookie).get(`/jobs/${jobId}`).expect(403);
    await start(ctx.classId, teacherCookie).expect(403);
    await api(app, adminCookie).get(`/jobs/${randomUUID()}`).expect(404);
  });

  it('reuses the running job when the same Admin clicks twice', async () => {
    const queue = app.get(JobQueue).queue('pdf');
    await queue.pause();
    try {
      const first = (await start().expect(202)).body as { jobId: string };
      const second = (await start().expect(202)).body as { jobId: string };
      expect(second.jobId).toBe(first.jobId);
      const other = (await start(ctx.classId, otherAdminCookie).expect(202)).body as {
        jobId: string;
      };
      expect(other.jobId).not.toBe(first.jobId);
      const status = await api(app, adminCookie).get(`/jobs/${first.jobId}`).expect(200);
      expect(status.body).toMatchObject({
        state: 'waiting',
        progress: { done: 0, total: CLASS_SIZE },
      });
    } finally {
      await queue.resume();
    }
  });

  it('marks a job expired once its file is gone, and refuses the download', async () => {
    const { jobId } = (await start().expect(202)).body as { jobId: string };
    await waitForJob(jobId);
    await app.get(FileStorage).delete(bulkReportCardsKey(jobId));
    const res = await api(app, adminCookie).get(`/jobs/${jobId}`).expect(200);
    expect(res.body).toMatchObject({ state: 'expired', downloadUrl: null });
    await download(jobId).expect(404);
  });

  it('refuses an unknown class and a class with no students', async () => {
    await start(randomUUID()).expect(404);
    const res = await start(ctx.emptyClassId).expect(409);
    expect(res.body).toMatchObject({ error: { code: 'CONFLICT' } });
  });
});
