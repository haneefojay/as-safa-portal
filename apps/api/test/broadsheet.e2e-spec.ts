import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import ExcelJS from 'exceljs';
import { PDFParse } from 'pdf-parse';
import { type Broadsheet, type ReportCard } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  FULL_CONDUCT,
  addClassSubjects,
  chooseSubjects,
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

describe('broadsheet (BE-5.3)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let adminCookie: string;
  let teacherCookie: string;
  let studentCookie: string;
  let ctx: { classId: string; termId: string; chemistryId: string; okafor: string };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    const ss1 = await createClass(prisma, { name: 'SS1 A', level: 'SSS', sortOrder: 40 });
    await createSignedClassTeacher(prisma, { classId: ss1.id, sessionId: session.id });
    const english = await createSubject(prisma, 'English Language');
    const maths = await createSubject(prisma, 'Mathematics');
    const chemistry = await createSubject(prisma, 'Chemistry');
    const literature = await createSubject(prisma, 'Literature in English');
    await addClassSubjects(prisma, ss1.id, session.id, [
      english.id,
      maths.id,
      chemistry.id,
      literature.id,
    ]);
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const termId = session.termIds[0];

    // SS: science students take Chemistry, arts students Literature.
    const plan: [string, string[], [number, number, number][]][] = [
      [
        'Adeyemi',
        [english.id, maths.id, chemistry.id],
        [
          [18, 17, 50],
          [15, 14, 45],
          [10, 12, 40],
        ],
      ],
      [
        'Bello',
        [english.id, maths.id, literature.id],
        [
          [12, 14, 30],
          [10, 10, 41],
          [15, 15, 45],
        ],
      ],
      [
        'Okafor',
        [english.id, maths.id, chemistry.id],
        [
          [20, 20, 55],
          [16, 14, 40],
          [17, 19, 52],
        ],
      ],
      [
        'Yusuf',
        [english.id, maths.id, literature.id],
        [
          [11, 9, 20],
          [8, 7, 25],
          [14, 13, 39],
        ],
      ],
    ];
    let okafor = '';
    for (const [lastName, subjects, scores] of plan) {
      const student = await createStudentUser(prisma, { lastName });
      const enrollmentId = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: session.id,
        classId: ss1.id,
      });
      if (lastName === 'Okafor') okafor = enrollmentId;
      await chooseSubjects(prisma, enrollmentId, subjects);
      await prisma.result.createMany({
        data: subjects.map((subjectId, i) => ({
          enrollmentId,
          subjectId,
          termId,
          test1: scores[i]![0],
          test2: scores[i]![1],
          exam: scores[i]![2],
          enteredById: admin.id,
          updatedById: admin.id,
        })),
      });
      await prisma.termComment.create({
        data: {
          enrollmentId,
          termId,
          classTeacherComment: 'Good.',
          classTeacherCommentAt: new Date(),
          ...FULL_CONDUCT,
        },
      });
      if (lastName === 'Yusuf') studentCookie = await login(app, student.loginId, student.password);
    }
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    adminCookie = await login(app, admin.loginId, admin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    ctx = { classId: ss1.id, termId, chemistryId: chemistry.id, okafor };
  });

  afterAll(async () => {
    await app.close();
  });

  const path = (suffix = '') => `/classes/${ctx.classId}/terms/${ctx.termId}/broadsheet${suffix}`;
  const getSheet = async (detail = 'totals'): Promise<Broadsheet> =>
    (await api(app, adminCookie).get(`${path()}?detail=${detail}`).expect(200)).body as Broadsheet;

  async function expectMatchesReportCards(sheet: Broadsheet): Promise<void> {
    for (const student of sheet.students) {
      const res = await api(app, adminCookie)
        .get(`/report-cards/${student.enrollmentId}/${ctx.termId}`)
        .expect(200);
      const card = res.body as ReportCard;
      expect(student.totalObtained).toBe(card.summary.totalObtained);
      expect(student.average).toBe(card.summary.average);
      expect(student.position).toBe(card.summary.position);
      expect(student.subjectsOffered).toBe(card.subjects.length);
      for (const subject of card.subjects) {
        const column = sheet.subjects.findIndex((s) => s.subjectId === subject.subjectId);
        expect(student.cells[column]?.total).toBe(subject.total);
        expect(student.cells[column]?.grade).toBe(subject.grade);
        expect(sheet.subjects[column]?.classAverage).toBe(subject.classAverage);
      }
    }
  }

  it('matches every student’s report card, before and after publishing', async () => {
    const draft = await getSheet();
    expect(draft.published).toBe(false);
    expect(draft.students).toHaveLength(4);
    await expectMatchesReportCards(draft);

    await api(app, adminCookie)
      .post(`/classes/${ctx.classId}/terms/${ctx.termId}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);
    const published = await getSheet();
    expect(published.published).toBe(true);
    await expectMatchesReportCards(published);
  });

  it('leaves subjects a student does not offer empty (not 0)', async () => {
    const sheet = await getSheet();
    const chemistry = sheet.subjects.findIndex((s) => s.subjectId === ctx.chemistryId);
    const bello = sheet.students.find((s) => s.surname === 'Bello')!;
    const okafor = sheet.students.find((s) => s.surname === 'Okafor')!;
    expect(bello.cells[chemistry]).toBeNull();
    expect(okafor.cells[chemistry]?.total).toBe(88);
    expect(sheet.subjects[chemistry]).toMatchObject({ offeredBy: 2, highest: 88, lowest: 62 });
  });

  it('adds Test 1, Test 2 and Exam with detail=components, and rejects other values', async () => {
    const sheet = await getSheet('components');
    const okafor = sheet.students.find((s) => s.enrollmentId === ctx.okafor)!;
    expect(okafor.cells[0]?.components).toEqual({ test1: 20, test2: 20, exam: 55 });
    expect((await getSheet()).students[0]?.cells[0]?.components).toBeNull();
    await api(app, adminCookie).get(`${path()}?detail=everything`).expect(400);
  });

  it('exports Excel with the same values, and audits it', async () => {
    const sheet = await getSheet();
    const res = await api(app, adminCookie)
      .get(path('.xlsx'))
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(res.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="SS1_A_First_Term_\d{4}-\d{4}_broadsheet\.xlsx"$/,
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as ArrayBuffer);
    const ws = workbook.worksheets[0]!;
    sheet.students.forEach((student, i) => {
      const row = ws.getRow(4 + i);
      student.cells.forEach((cell, s) => {
        expect(row.getCell(4 + s).value).toBe(cell === null ? null : (cell.total ?? '—'));
      });
      const summary = 4 + sheet.subjects.length;
      expect(row.getCell(summary).value).toBe(student.totalObtained);
      expect(row.getCell(summary + 1).value).toBe(student.average);
      expect(row.getCell(summary + 2).value).toBe(student.position);
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'export.downloaded' },
    });
    expect(audit).toMatchObject({ entityType: 'SchoolClass', entityId: ctx.classId });
    expect(audit.meta).toEqual({ export: 'broadsheet-xlsx', termId: ctx.termId, detail: 'totals' });
  });

  it('exports an A4 landscape PDF with the same numbers, and audits it', async () => {
    const sheet = await getSheet();
    const res = await api(app, adminCookie)
      .get(`${path('.pdf')}?detail=components`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    const parser = new PDFParse({ data: new Uint8Array(res.body as Buffer) });
    const text = (await parser.getText()).text;
    await parser.destroy();
    expect(text).toContain('Broadsheet: SS1 A, First Term');
    for (const student of sheet.students) {
      expect(text).toContain(student.surname.toUpperCase());
      expect(text).toContain(student.average!.toFixed(2));
    }
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'export.downloaded' },
    });
    expect(audit.meta).toMatchObject({ export: 'broadsheet-pdf', detail: 'components' });
  });

  it('is for Admins only (Q11) and 404s an unknown class or term', async () => {
    for (const suffix of ['', '.xlsx', '.pdf']) {
      await api(app, teacherCookie).get(path(suffix)).expect(403);
      await api(app, studentCookie).get(path(suffix)).expect(403);
      await api(app).get(path(suffix)).expect(401);
    }
    await api(app, adminCookie)
      .get(`/classes/${randomUUID()}/terms/${ctx.termId}/broadsheet`)
      .expect(404);
    await api(app, adminCookie)
      .get(`/classes/${ctx.classId}/terms/${randomUUID()}/broadsheet`)
      .expect(404);
  });
});
