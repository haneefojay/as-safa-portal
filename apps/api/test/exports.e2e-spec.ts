import { createHash } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import { unzipSync } from 'fflate';
import { FileStorage } from '../src/infra/file-storage/file-storage.service';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { EXPORT_COLUMNS, fullExportKey } from '../src/modules/exports/full-export';
import { WorkerModule } from '../src/worker/worker.module';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  createClass,
  createClassTeacher,
  createSession,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createTeachingAssignment,
  createUser,
  enroll,
} from './utils/fixtures';
import { api, binary, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

/** A parent-link token and an SMS text that must never leave the portal in an export. */
const PLANTED_TOKEN = 'ZzExportMustNotLeak0001';
const PLANTED_SMS = 'Results ready: SECRET-SMS-BODY-0001';

const EXPECTED_FILES = [
  'README.txt',
  'classes-and-subjects.xlsx',
  'comments.xlsx',
  'enrollments.xlsx',
  'publication-history.xlsx',
  'results_2026-2027_First_Term.xlsx',
  'students.xlsx',
  'teachers.xlsx',
];

/** Sheet name → header row and data rows, for every sheet of a workbook. */
async function readBook(
  bytes: Uint8Array,
): Promise<Map<string, { header: string[]; rows: unknown[][] }>> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
  const sheets = new Map<string, { header: string[]; rows: unknown[][] }>();
  workbook.eachSheet((ws) => {
    const all: unknown[][] = [];
    ws.eachRow((row) => all.push((row.values as unknown[]).slice(1)));
    const [header = [], ...rows] = all;
    sheets.set(ws.name, { header: header.map(String), rows });
  });
  return sheets;
}

describe('full data export (BE-9.3)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let worker: TestingModule;
  let adminCookie: string;
  let otherAdminCookie: string;
  let superCookie: string;
  let teacherCookie: string;
  let studentCookie: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    await resetDatabase(prisma);
    await redis.client.flushdb();

    const session = await createSession(prisma, { current: true });
    const termId = session.termIds[0] ?? '';
    const jss2 = await createClass(prisma, { name: 'JSS2 A', level: 'JSS', sortOrder: 20 });
    const maths = await createSubject(prisma, 'Mathematics');
    const english = await createSubject(prisma, 'English Language');
    await addClassSubjects(prisma, jss2.id, session.id, [maths.id, english.id]);
    const teacher = await createTeacherUser(prisma, { teacherNumber: 'ASA-T001' });
    await createTeachingAssignment(prisma, {
      teacherId: teacher.teacherId,
      classId: jss2.id,
      subjectId: maths.id,
      sessionId: session.id,
    });
    await createClassTeacher(prisma, {
      teacherId: teacher.teacherId,
      classId: jss2.id,
      sessionId: session.id,
    });
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const ada = await createStudentUser(prisma, {
      admissionNumber: 'ASA/2026/001',
      firstName: 'Ada',
      lastName: 'Bello',
    });
    const enrollmentId = await enroll(prisma, {
      studentId: ada.studentId,
      sessionId: session.id,
      classId: jss2.id,
    });
    await prisma.term.update({ where: { id: termId }, data: { daysOpened: 60 } });
    await prisma.result.createMany({
      data: [
        { subjectId: maths.id, test1: 18, test2: 15, exam: 50 },
        { subjectId: english.id, test1: 12, test2: null, test2Absent: true, exam: 40 },
      ].map((r) => ({ ...r, enrollmentId, termId, enteredById: admin.id, updatedById: admin.id })),
    });
    await prisma.termComment.create({
      data: {
        enrollmentId,
        termId,
        classTeacherComment: 'A steady term.',
        classTeacherCommentAt: new Date(),
        daysPresent: 57,
        punctuality: 8,
      },
    });
    const publication = await prisma.resultPublication.create({
      data: {
        classId: jss2.id,
        termId,
        status: 'PUBLISHED',
        version: 1,
        publishedById: admin.id,
        publishedAt: new Date('2026-12-10T10:00:00Z'),
      },
    });
    await prisma.parentLink.create({
      data: {
        enrollmentId,
        termId,
        tokenHash: createHash('sha256').update(PLANTED_TOKEN).digest('hex'),
      },
    });
    await prisma.smsLog.create({
      data: {
        kind: 'RESULTS_LINK',
        sourceId: publication.id,
        enrollmentId,
        dedupeKey: 'export-test-1',
        phone: '+2348031234567',
        message: `${PLANTED_SMS} https://example.test/r/${PLANTED_TOKEN}`,
        segments: 1,
      },
    });

    const otherAdmin = await createUser(prisma, { role: 'ADMIN' });
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    adminCookie = await login(app, admin.loginId, admin.password);
    otherAdminCookie = await login(app, otherAdmin.loginId, otherAdmin.password);
    superCookie = await login(app, superAdmin.loginId, superAdmin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    studentCookie = await login(app, ada.loginId, ada.password);

    worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    await worker.init();
  }, 120_000);

  afterAll(async () => {
    await worker.close();
    await app.close();
  });

  async function waitForJob(jobId: string, cookie = adminCookie): Promise<Record<string, unknown>> {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const res = await api(app, cookie).get(`/jobs/${jobId}`).expect(200);
      const body = res.body as { state: string };
      if (body.state === 'completed' || body.state === 'failed')
        return res.body as Record<string, unknown>;
      if (Date.now() > deadline) throw new Error(`Job ${jobId} still ${body.state}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  const download = (jobId: string, cookie = adminCookie) =>
    api(app, cookie).get(`/jobs/${jobId}/download`).buffer(true).parse(binary);

  let files: Record<string, Uint8Array>;

  it('exports the school as Excel files in a zip, audited on download', async () => {
    const { jobId } = (await api(app, adminCookie).post('/exports/full').expect(202)).body as {
      jobId: string;
    };
    expect(await waitForJob(jobId)).toEqual({
      jobId,
      state: 'completed',
      progress: { done: 7, total: 7 },
      downloadUrl: `/api/v1/jobs/${jobId}/download`,
    });

    const file = await download(jobId).expect(200);
    expect(file.headers['content-type']).toBe('application/zip');
    expect(file.headers['cache-control']).toBe('private, no-store');
    expect(file.headers['content-disposition']).toMatch(
      /^attachment; filename="[A-Za-z0-9_-]+_data_export_\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    files = unzipSync(new Uint8Array(file.body as Buffer));
    expect(Object.keys(files).sort()).toEqual(EXPECTED_FILES);

    const audit = await prisma.auditLog.findMany({ where: { action: 'export.downloaded' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entityType: 'DataExport', entityId: jobId });
    expect(audit[0]?.meta).toMatchObject({ export: 'full' });
  });

  it('has exactly the agreed columns in every sheet, and no sensitive ones', async () => {
    const expected: Record<string, Record<string, readonly string[]>> = {
      'students.xlsx': { Students: EXPORT_COLUMNS.students },
      'teachers.xlsx': { Teachers: EXPORT_COLUMNS.teachers, Admins: EXPORT_COLUMNS.admins },
      'classes-and-subjects.xlsx': {
        Classes: EXPORT_COLUMNS.classes,
        Subjects: EXPORT_COLUMNS.subjects,
        Departments: EXPORT_COLUMNS.departments,
        'Class subjects': EXPORT_COLUMNS.classSubjects,
        'Subject groups': EXPORT_COLUMNS.subjectGroups,
        'Subject teachers': EXPORT_COLUMNS.teachingAssignments,
        'Class teachers': EXPORT_COLUMNS.classTeachers,
      },
      'enrollments.xlsx': { '2026-2027': EXPORT_COLUMNS.enrollments },
      'results_2026-2027_First_Term.xlsx': { 'JSS2 A': EXPORT_COLUMNS.results },
      'comments.xlsx': { Comments: EXPORT_COLUMNS.comments },
      'publication-history.xlsx': { Publications: EXPORT_COLUMNS.publications },
    };
    for (const [name, sheets] of Object.entries(expected)) {
      const book = await readBook(files[name] ?? new Uint8Array());
      expect([...book.keys()]).toEqual(Object.keys(sheets));
      for (const [sheet, columns] of Object.entries(sheets)) {
        const header = book.get(sheet)?.header ?? [];
        expect(header).toEqual([...columns]);
        for (const column of header) {
          expect(column).not.toMatch(/password|hash|token|session id|message|sms|link/i);
        }
      }
    }
  });

  it('never contains password hashes, parent-link tokens or SMS texts', () => {
    const text = Object.values(files)
      .map((bytes) => {
        // xlsx files are zips of XML: look inside them too.
        try {
          return Object.values(unzipSync(bytes))
            .map((part) => Buffer.from(part).toString('utf8'))
            .join('\n');
        } catch {
          return Buffer.from(bytes).toString('utf8');
        }
      })
      .join('\n');
    expect(text).toContain('ASA/2026/001'); // Sanity: the student is there.
    expect(text).not.toContain(PLANTED_TOKEN);
    expect(text).not.toContain(createHash('sha256').update(PLANTED_TOKEN).digest('hex'));
    expect(text).not.toContain('SECRET-SMS-BODY');
    expect(text).not.toMatch(/\$argon2id\$/);
    expect(text).not.toContain('+2348031234567'); // Phones are written for display.
  });

  it('writes the values the school expects', async () => {
    const students = await readBook(files['students.xlsx'] ?? new Uint8Array());
    expect(students.get('Students')?.rows[0]).toEqual(
      expect.arrayContaining([
        'ASA/2026/001',
        'Bello',
        'Ada',
        '1 May 2014',
        '0803 123 4567',
        'JSS2 A',
      ]),
    );
    const results = await readBook(files['results_2026-2027_First_Term.xlsx'] ?? new Uint8Array());
    const rows = results.get('JSS2 A')?.rows ?? [];
    // English: ABS for Test 2 counts as 0 → 52; Mathematics 83 → A (default bands).
    expect(rows).toEqual([
      ['ASA/2026/001', 'Bello Ada', 'English Language', 12, 'ABS', 40, 52, 'D', 'Yes'],
      ['ASA/2026/001', 'Bello Ada', 'Mathematics', 18, 15, 50, 83, 'A', 'Yes'],
    ]);
    const comments = await readBook(files['comments.xlsx'] ?? new Uint8Array());
    expect(comments.get('Comments')?.rows[0]).toEqual(
      expect.arrayContaining(['A steady term.', 60, 57, 3, 8]),
    );
    const publications = await readBook(files['publication-history.xlsx'] ?? new Uint8Array());
    expect(publications.get('Publications')?.rows[0]).toEqual(
      expect.arrayContaining(['JSS2 A', 'Published', 1, '10 Dec 2026']),
    );
    const readme = Buffer.from(files['README.txt'] ?? new Uint8Array()).toString('utf8');
    expect(readme).toContain('Not included: passwords');
  });

  it('keeps the file for 24 hours in tmp/exports', async () => {
    const storage = worker.get(FileStorage);
    const { jobId } = (await api(app, superCookie).post('/exports/full').expect(202)).body as {
      jobId: string;
    };
    await waitForJob(jobId, superCookie);
    expect(await storage.exists(fullExportKey(jobId))).toBe(true);
    await storage.delete(fullExportKey(jobId));
    const res = await api(app, superCookie).get(`/jobs/${jobId}`).expect(200);
    expect(res.body).toMatchObject({ state: 'expired', downloadUrl: null });
    await download(jobId, superCookie).expect(404);
  });

  it('is for Admins only', async () => {
    await api(app, teacherCookie).post('/exports/full').expect(403);
    await api(app, studentCookie).post('/exports/full').expect(403);
  });

  it("hides one Admin's export from another Admin (404)", async () => {
    const { jobId } = (await api(app, adminCookie).post('/exports/full').expect(202)).body as {
      jobId: string;
    };
    await api(app, otherAdminCookie).get(`/jobs/${jobId}`).expect(404);
    await download(jobId, otherAdminCookie).expect(404);
    await waitForJob(jobId);
  });
});
