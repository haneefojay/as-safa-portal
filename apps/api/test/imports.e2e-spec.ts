import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { type NestExpressApplication } from '@nestjs/platform-express';
import ExcelJS from 'exceljs';
import { unzipSync } from 'fflate';
import { IMPORT_MAX_FILE_BYTES } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { SmsService } from '../src/modules/sms/sms.service';
import { FileStorage } from '../src/infra/file-storage/file-storage.service';
import { IdempotencyService } from '../src/infra/idempotency/idempotency.service';
import { JobQueue } from '../src/infra/queue/job-queue.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { credentialsKey } from '../src/modules/imports/credentials-vault.service';
import { expireImportBatches } from '../src/modules/imports/import-expiry';
import { MaintenanceProcessor } from '../src/worker/maintenance.processor';
import { createTestApp } from './utils/create-test-app';
import { createClass, createDepartment, createSession, createUser, enroll } from './utils/fixtures';
import { api, binary, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const FIXTURES = join(__dirname, 'fixtures', 'imports');
const fixture = (name: string) => readFileSync(join(FIXTURES, name));

async function readWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook;
}

function rowValues(sheet: ExcelJS.Worksheet, n: number): unknown[] {
  const values = sheet.getRow(n).values as unknown[];
  return values.slice(1); // ExcelJS rows are 1-based
}

async function workbookWith(sheetName: string, rows: unknown[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

const STUDENT_HEADERS = [
  'Student ID',
  'Admission Number',
  'First name',
  'Middle name',
  'Last name',
  'Date of birth',
  'Parent phone',
  'Class',
  'Department',
  'Home address',
  'State of origin',
  'Residency',
];

describe('bulk import (BE-3)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let cookie: string;
  let adminId: string;
  let sessionId: string;
  let jss1: { id: string };
  let primary3: { id: string };
  let science: { id: string };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    adminId = admin.id;
    cookie = await login(app, admin.loginId, admin.password);
    sessionId = (await createSession(prisma, { current: true })).id;
    jss1 = await createClass(prisma, { name: 'JSS1 A', level: 'JSS', sortOrder: 10 });
    primary3 = await createClass(prisma, { name: 'Primary 3', level: 'PRIMARY', sortOrder: 5 });
    await createClass(prisma, { name: 'SS1 A', level: 'SSS', sortOrder: 20 });
    science = await createDepartment(prisma, 'Science');
    await createDepartment(prisma, 'Business');
  });

  afterAll(async () => {
    await app.close();
  });

  const upload = (type: 'students' | 'teachers', file: Buffer, name = `${type}.xlsx`) =>
    api(app, cookie).post(`/imports/${type}`).attach('file', file, name);

  const stage = async (type: 'students' | 'teachers', fixtureName: string) => {
    const res = await upload(type, fixture(fixtureName), fixtureName).expect(201);
    return res.body as { id: string; summary: Record<string, number>; status: string };
  };

  const rows = async (id: string, query = 'pageSize=100') =>
    (await api(app, cookie).get(`/imports/${id}?${query}`).expect(200)).body.rows.items as {
      rowNumber: number;
      status: string;
      errors: { column: string | null; message: string }[];
      warnings: string[];
      cells: Record<string, string>;
      outcome: string | null;
    }[];

  const commit = (id: string, mode = 'create-only', key: string | null = randomUUID()) => {
    const req = api(app, cookie).post(`/imports/${id}/commit`).send({ mode });
    return key ? req.set('Idempotency-Key', key) : req;
  };

  const downloadZip = (id: string) =>
    api(app, cookie).get(`/imports/${id}/credentials.zip`).buffer(true).parse(binary);

  async function credentialsFromZip(zip: Buffer) {
    const files = unzipSync(new Uint8Array(zip));
    const workbook = await readWorkbook(Buffer.from(files['credentials.xlsx']!));
    const sheet = workbook.getWorksheet('Logins')!;
    const list: { name: string; className: string; loginId: string; password: string }[] = [];
    sheet.eachRow((row, n) => {
      if (n === 1) return;
      const [name, className, loginId, password] = (row.values as unknown[]).slice(1) as string[];
      list.push({
        name: name!,
        className: className ?? '',
        loginId: loginId!,
        password: password!,
      });
    });
    return { files, list };
  }

  // ---------------------------------------------------------------------- BE-3.1 templates

  describe('templates (BE-3.1)', () => {
    it('student template has the header row, instructions, text columns and dropdowns', async () => {
      const res = await api(app, cookie)
        .get('/imports/templates/students.xlsx')
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      expect(res.headers['content-disposition']).toContain('students-template.xlsx');
      expect(res.headers['cache-control']).toBe('no-store');

      const workbook = await readWorkbook(res.body as Buffer);
      const sheet = workbook.getWorksheet('Students')!;
      expect(rowValues(sheet, 1)).toEqual(STUDENT_HEADERS);
      expect(sheet.getCell('A2').value).toBeNull(); // no example row on the data sheet
      expect(sheet.getColumn(6).numFmt).toBe('@'); // date of birth kept as text
      expect(sheet.getColumn(7).numFmt).toBe('@'); // phone keeps its leading zero

      const classValidation = sheet.getCell('H2').dataValidation;
      expect(classValidation).toMatchObject({ type: 'list' });
      expect(classValidation.formulae?.[0]).toMatch(/^Lists!\$A\$2:\$A\$4$/);
      expect(sheet.getCell('K2').dataValidation).toMatchObject({ type: 'list' });
      expect(sheet.getCell('L2').dataValidation.formulae?.[0]).toContain('Lists!');

      const lists = workbook.getWorksheet('Lists')!;
      expect(lists.state).toBe('hidden');
      expect(rowValues(lists, 2)[0]).toBe('Primary 3'); // sort order: Primary 3, JSS1 A, SS1 A
      expect(workbook.getWorksheet('Instructions')).toBeDefined();
    });

    it('teacher template: Teacher ID, First name, Last name, Phone', async () => {
      const res = await api(app, cookie)
        .get('/imports/templates/teachers.xlsx')
        .buffer(true)
        .parse(binary)
        .expect(200);
      const workbook = await readWorkbook(res.body as Buffer);
      expect(rowValues(workbook.getWorksheet('Teachers')!, 1)).toEqual([
        'Teacher ID',
        'First name',
        'Last name',
        'Phone',
      ]);
    });

    it('a filled-in template uploads straight back; the empty one has no rows', async () => {
      const res = await api(app, cookie)
        .get('/imports/templates/students.xlsx')
        .buffer(true)
        .parse(binary)
        .expect(200);
      const empty = await upload('students', res.body as Buffer).expect(400);
      expect(empty.body.error.code).toBe('INVALID_FILE');

      const workbook = await readWorkbook(res.body as Buffer);
      const values = [
        'T/1',
        'T-ADM-1',
        'Ada',
        '',
        'Obi',
        '01/02/2014',
        '08031112222',
        'JSS1 A',
        '',
        '1 Road',
        'Ogun',
        'Day',
      ];
      const row = workbook.getWorksheet('Students')!.getRow(2);
      values.forEach((value, i) => {
        row.getCell(i + 1).value = value;
      });
      const filled = Buffer.from(await workbook.xlsx.writeBuffer());
      const staged = await upload('students', filled).expect(201);
      expect(staged.body.summary).toMatchObject({ total: 1, valid: 1, creates: 1 });
    });
  });

  // --------------------------------------------------------- BE-3.2 upload and validate

  describe('upload and validate (BE-3.2)', () => {
    it('stages a clean file: every row valid, phones masked in the preview', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      expect(batch.status).toBe('STAGED');
      expect(batch.summary).toEqual({
        total: 6,
        valid: 6,
        invalid: 0,
        duplicates: 0,
        updates: 0,
        creates: 6,
      });
      const items = await rows(batch.id);
      expect(items.map((r) => r.rowNumber)).toEqual([2, 3, 4, 5, 6, 7]);
      expect(items[0]!.cells['Parent phone']).toBe('+234803****001');
      expect(items[4]!.cells).toMatchObject({ Class: 'ss1a', Department: 'business' });
      expect(items[5]!.cells.Residency).toBe('Day');
      // Nothing but the batch is written.
      expect(await prisma.student.count()).toBe(0);
    });

    it('lists every error in a row with its column name', async () => {
      const batch = await stage('students', 'students-errors.xlsx');
      expect(batch.summary).toMatchObject({ total: 10, valid: 5, invalid: 5, duplicates: 0 });
      const invalid = await rows(batch.id, 'status=invalid');
      const byRow = Object.fromEntries(invalid.map((r) => [r.rowNumber, r.errors]));
      expect(byRow[4]).toEqual([
        { column: 'Parent phone', message: expect.stringContaining('Nigerian mobile') },
      ]);
      expect(byRow[4]).toHaveLength(1);
      expect(byRow[5]).toEqual([
        { column: 'Date of birth', message: expect.stringContaining('DD/MM/YYYY') },
      ]);
      expect(byRow[7]).toEqual([{ column: 'Class', message: expect.stringContaining('JSS 9') }]);
      expect(byRow[8]).toEqual([{ column: 'Last name', message: 'Required.' }]);
      expect(byRow[10]).toEqual([
        { column: 'State of origin', message: expect.stringContaining('Lagoss') },
      ]);
      // An invalid phone is shown as typed, so the Admin can see what to fix.
      expect(invalid.find((r) => r.rowNumber === 4)!.cells['Parent phone']).toBe('0123');
    });

    it('collects several errors from one row', async () => {
      const file = await workbookWith('Students', [
        STUDENT_HEADERS,
        ['X/1', 'ADM-X1', 'Ada', '', '', 'soon', '123', 'Nowhere', '', 'x', 'Mars', 'Hostel'],
      ]);
      const res = await upload('students', file).expect(201);
      const [row] = await rows((res.body as { id: string }).id);
      expect(row!.errors.map((e) => e.column)).toEqual(
        expect.arrayContaining([
          'Last name',
          'Date of birth',
          'Parent phone',
          'Home address',
          'State of origin',
          'Residency',
        ]),
      );
      expect(row!.errors.length).toBeGreaterThanOrEqual(6);
    });

    it('errors.xlsx gives back the invalid rows as typed with an Errors column; the fixed file imports', async () => {
      const batch = await stage('students', 'students-errors.xlsx');
      const res = await api(app, cookie)
        .get(`/imports/${batch.id}/errors.xlsx`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-disposition']).toContain('rows with errors.xlsx');
      const workbook = await readWorkbook(res.body as Buffer);
      const sheet = workbook.getWorksheet('Students')!;
      expect(rowValues(sheet, 1)).toEqual([...STUDENT_HEADERS, 'Errors']);
      expect(sheet.actualRowCount).toBe(6);
      expect(rowValues(sheet, 2)[6]).toBe('0123');
      expect(String(rowValues(sheet, 2)[12])).toMatch(/^Row 4: Parent phone: /);

      // Fix the five rows and upload the same file again.
      const fixes: Record<number, [number, string]> = {
        2: [6, '08031000013'],
        3: [5, '28/02/2013'],
        4: [7, 'JSS1 A'],
        5: [4, 'Okafor'],
        6: [10, 'Lagos'],
      };
      for (const [n, [col, value]] of Object.entries(fixes)) {
        sheet.getRow(Number(n)).getCell(col + 1).value = value;
      }
      const fixed = Buffer.from(await workbook.xlsx.writeBuffer());
      const second = await upload('students', fixed, 'fixed.xlsx').expect(201);
      expect(second.body.summary).toMatchObject({ total: 5, valid: 5, invalid: 0 });
    });

    it('marks in-file duplicates; only the first row of each identifier counts', async () => {
      const batch = await stage('students', 'students-duplicates.xlsx');
      expect(batch.summary).toMatchObject({ total: 4, valid: 2, duplicates: 2 });
      const dups = await rows(batch.id, 'status=duplicate');
      expect(dups.map((r) => [r.rowNumber, r.errors])).toEqual([
        [4, [{ column: 'Admission Number', message: 'Same Admission Number as row 2.' }]],
        [5, [{ column: 'Student ID', message: 'Same Student ID as row 3.' }]],
      ]);
    });

    it('matches the database: same record → update (with a class warning), someone else → invalid', async () => {
      const existing = await importOne('FX/0031', 'ADM-0031');
      await enroll(prisma, { studentId: existing, sessionId, classId: jss1.id });
      await importOne('FX/9999', 'ADM-0032');

      const batch = await stage('students', 'students-conflicts.xlsx');
      expect(batch.summary).toMatchObject({
        total: 3,
        valid: 2,
        updates: 1,
        creates: 1,
        invalid: 1,
      });
      const [update, conflict, create] = await rows(batch.id);
      expect(update).toMatchObject({ status: 'update' });
      expect(update!.warnings).toEqual([expect.stringContaining('already in JSS1 A this session')]);
      expect(conflict).toMatchObject({
        status: 'invalid',
        errors: [{ column: 'Admission Number', message: expect.stringContaining('FX/9999') }],
      });
      expect(create!.status).toBe('valid');
    });

    it('reads messy files: title row, header aliases, date cells and serials, phone formats', async () => {
      const batch = await stage('students', 'students-formats.xlsx');
      expect(batch.summary).toMatchObject({ total: 4, valid: 4 });
      const items = await rows(batch.id);
      expect(items.map((r) => r.rowNumber)).toEqual([4, 5, 7, 8]); // title + blank rows skipped
      expect(items.map((r) => r.cells['Date of birth'])).toEqual([
        '14/03/2013',
        '16/03/2013',
        '04/03/2013',
        '01/07/2013',
      ]);
      expect(items.map((r) => r.cells['State of origin'])).toEqual([
        'Anambra',
        'Lagos',
        'FCT',
        'Akwa Ibom',
      ]);
      expect(items[0]!.cells).toMatchObject({
        'First name': 'Chioma',
        'Last name': 'Nwosu',
        'Home address': '4 Okafor Close',
      });
      expect(items[1]!.cells).toMatchObject({ 'Middle name': 'Ade', Residency: 'Boarding' });
      expect(items[2]!.cells).toMatchObject({ 'First name': "O'Neil", 'Last name': 'McDonald' });
      expect(items.every((r) => r.cells['Parent phone']!.startsWith('+234803****'))).toBe(true);
    });

    it('stages teachers: valid, invalid phone and in-file duplicate phone', async () => {
      const batch = await stage('teachers', 'teachers-mixed.xlsx');
      expect(batch.summary).toMatchObject({ total: 5, valid: 3, invalid: 1, duplicates: 1 });
      const items = await rows(batch.id);
      expect(items[1]!.cells).toMatchObject({ 'First name': 'Bola', 'Last name': 'Ahmed' });
      expect(items[3]!.errors).toEqual([
        { column: 'Phone', message: expect.stringContaining('Nigerian mobile') },
      ]);
      expect(items[4]!.errors).toEqual([{ column: 'Phone', message: 'Same Phone as row 2.' }]);
    });

    it('refuses files that are not .xlsx, too large, empty or missing columns', async () => {
      const csv = await upload('students', fixture('csv-renamed.xlsx')).expect(400);
      expect(csv.body.error).toMatchObject({
        code: 'INVALID_FILE',
        message: expect.stringContaining('CSV'),
      });

      const xls = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(100)]);
      expect((await upload('students', xls).expect(400)).body.error.message).toContain('.xls');

      const big = Buffer.alloc(IMPORT_MAX_FILE_BYTES + 1, 0x50);
      await upload('students', big).expect(413);

      const none = await api(app, cookie).post('/imports/students').expect(400);
      expect(none.body.error.code).toBe('INVALID_FILE');

      const missing = await upload(
        'students',
        await workbookWith('Students', [['Student ID', 'Admission Number', 'First name']]),
      ).expect(400);
      expect(missing.body.error.message).toContain('Missing columns: Last name, Date of birth');
      expect(await prisma.importBatch.count()).toBe(0);
    });

    it('refuses more than 3,000 rows', async () => {
      const many = [STUDENT_HEADERS, ...Array.from({ length: 3001 }, (_, i) => [`S${i}`])];
      const res = await upload('students', await workbookWith('Students', many)).expect(400);
      expect(res.body.error.message).toContain('more than 3,000 rows');
    });

    it('student import needs a current session', async () => {
      await prisma.term.updateMany({ data: { isActive: false } });
      await prisma.academicSession.updateMany({ data: { status: 'UPCOMING' } });
      const res = await upload('students', fixture('students-clean.xlsx')).expect(409);
      expect(res.body.error.code).toBe('NO_CURRENT_SESSION');
    });

    it('lists batches newest first without rows; discards a staged batch', async () => {
      const first = await stage('students', 'students-clean.xlsx');
      const second = await stage('teachers', 'teachers-mixed.xlsx');
      const list = await api(app, cookie).get('/imports').expect(200);
      expect((list.body.items as { id: string }[]).map((b) => b.id)).toEqual([second.id, first.id]);
      expect(list.body.items[0]).not.toHaveProperty('rows');
      expect(list.body.items[0].createdBy).toEqual({
        id: adminId,
        displayName: expect.any(String),
      });
      const filtered = await api(app, cookie).get('/imports?type=STUDENTS').expect(200);
      expect(filtered.body.total).toBe(1);

      await api(app, cookie).delete(`/imports/${first.id}`).expect(204);
      await api(app, cookie).get(`/imports/${first.id}`).expect(404);
    });

    it('paginates and filters rows', async () => {
      const batch = await stage('students', 'students-errors.xlsx');
      const res = await api(app, cookie)
        .get(`/imports/${batch.id}?status=valid&page=2&pageSize=2`)
        .expect(200);
      expect(res.body.rows).toMatchObject({ page: 2, pageSize: 2, total: 5 });
      expect((res.body.rows.items as { rowNumber: number }[]).map((r) => r.rowNumber)).toEqual([
        6, 9,
      ]);
    });

    it('an expired batch shows no rows and cannot be committed or exported', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      await prisma.importBatch.update({
        where: { id: batch.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const res = await api(app, cookie).get(`/imports/${batch.id}`).expect(200);
      expect(res.body.status).toBe('EXPIRED');
      expect(res.body.rows.items).toEqual([]);
      expect((await commit(batch.id).expect(410)).body.error.code).toBe('IMPORT_EXPIRED');
      await api(app, cookie).get(`/imports/${batch.id}/errors.xlsx`).expect(410);
    });
  });

  // ------------------------------------------------------- BE-3.3 commit and credentials

  describe('commit and credentials (BE-3.3)', () => {
    it('creates users, students and enrollments, audited; the batch is COMMITTED', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      const before = Date.now();
      const res = await commit(batch.id).expect(200);
      expect(res.body).toMatchObject({ created: 6, updated: 0, skipped: 0 });
      const until = Date.parse(res.body.credentialsAvailableUntil as string);
      expect(until - before).toBeGreaterThan(59 * 60 * 1000);
      expect(until - before).toBeLessThan(61 * 60 * 1000);

      const students = await prisma.student.findMany({
        include: { user: true, enrollments: { include: { schoolClass: true } } },
        orderBy: { studentNumber: 'asc' },
      });
      expect(students).toHaveLength(6);
      expect(students.every((s) => s.user.mustChangePassword && s.user.role === 'STUDENT')).toBe(
        true,
      );
      expect(students[0]!.user.loginId).toBe('ADM-0001');
      expect(students.map((s) => s.enrollments[0]!.schoolClass.name)).toEqual([
        'JSS1 A',
        'JSS1 A',
        'Primary 3',
        'SS1 A',
        'SS1 A',
        'JSS1 A',
      ]);
      expect(students[3]!.enrollments[0]!.departmentId).toBe(science.id);
      expect(students[3]!.enrollments[0]!.sessionId).toBe(sessionId);
      expect(students[1]!.residency).toBe('BOARDING');

      const actions = await prisma.auditLog.groupBy({ by: ['action'], _count: true });
      expect(Object.fromEntries(actions.map((a) => [a.action, a._count]))).toMatchObject({
        'user.created': 6,
        'enrollment.changed': 6,
        'import.committed': 1,
      });
      const committed = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'import.committed' },
      });
      expect(committed).toMatchObject({ entityType: 'ImportBatch', entityId: batch.id });
      expect(committed.meta).toMatchObject({ created: 6, mode: 'create-only' });

      const detail = await api(app, cookie).get(`/imports/${batch.id}`).expect(200);
      expect(detail.body).toMatchObject({
        status: 'COMMITTED',
        commitMode: 'create-only',
        committedBy: { id: adminId },
        commitResult: res.body,
      });
      expect(
        (detail.body.rows.items as { outcome: string }[]).every((r) => r.outcome === 'created'),
      ).toBe(true);
    });

    it('needs an Idempotency-Key; replays the first result; a new key or new body is refused', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      const missing = await commit(batch.id, 'create-only', null).expect(400);
      expect(missing.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');

      const key = randomUUID();
      const first = await commit(batch.id, 'create-only', key).expect(200);
      const replay = await commit(batch.id, 'create-only', key).expect(200);
      expect(replay.body).toEqual(first.body);
      expect(await prisma.student.count()).toBe(6);

      const reused = await commit(batch.id, 'create-and-update', key).expect(409);
      expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
      const again = await commit(batch.id).expect(409);
      expect(again.body.error.code).toBe('IMPORT_ALREADY_COMMITTED');
      await api(app, cookie).delete(`/imports/${batch.id}`).expect(409);
    });

    it('credentials.zip holds both files, is audited, and is gone after one download', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      await commit(batch.id).expect(200);
      const res = await downloadZip(batch.id).expect(200);
      const { files, list } = await credentialsFromZip(res.body as Buffer);
      expect(Object.keys(files).sort()).toEqual(['credential-slips.pdf', 'credentials.xlsx']);
      expect(Buffer.from(files['credential-slips.pdf']!).subarray(0, 4).toString()).toBe('%PDF');
      expect(list).toHaveLength(6);
      expect(list[0]).toMatchObject({
        className: 'JSS1 A',
        loginId: expect.stringMatching(/^ADM-/),
      });
      expect(list.every((c) => /^[A-Za-z0-9]{6}$/.test(c.password))).toBe(true);
      expect(await redis.client.exists(credentialsKey(batch.id))).toBe(0);

      // The temporary password works and forces a change.
      const student = list.find((c) => c.loginId === 'ADM-0001')!;
      const loginRes = await api(app)
        .post('/auth/login')
        .send({ loginId: student.loginId, password: student.password })
        .expect(200);
      expect(loginRes.body.user.mustChangePassword).toBe(true);

      const second = await downloadZip(batch.id).expect(410);
      expect((second.body as Buffer).toString()).toContain('CREDENTIALS_ALREADY_DOWNLOADED');
      const detail = await api(app, cookie).get(`/imports/${batch.id}`).expect(200);
      expect(detail.body.credentialsDownloadedBy).toMatchObject({ id: adminId });
      expect(detail.body.credentialsDownloadedAt).toEqual(expect.any(String));

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'export.downloaded' },
      });
      expect(audit).toMatchObject({ entityType: 'ImportBatch', entityId: batch.id });
      expect(audit.meta).toMatchObject({ export: 'import-credentials', count: 6 });
      // No generated password anywhere in the audit log.
      const allAudit = JSON.stringify(await prisma.auditLog.findMany());
      for (const c of list) expect(allAudit).not.toContain(c.password);
    });

    it('credentials expire after the TTL (410) and do not exist before commit (409)', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      await downloadZip(batch.id).expect(409);
      await commit(batch.id).expect(200);
      expect(await redis.client.ttl(credentialsKey(batch.id))).toBeGreaterThan(3500);
      await redis.client.del(credentialsKey(batch.id)); // as if the hour had passed
      const res = await downloadZip(batch.id).expect(410);
      expect((res.body as Buffer).toString()).toContain('CREDENTIALS_EXPIRED');
    });

    it('update mode updates profiles only: never passwords, never the class of an enrolled student', async () => {
      const existing = await importOne('FX/0031', 'ADM-0031');
      await enroll(prisma, { studentId: existing, sessionId, classId: jss1.id });
      await importOne('FX/9999', 'ADM-0032');
      const before = await prisma.student.findUniqueOrThrow({
        where: { id: existing },
        include: { user: true },
      });

      const batch = await stage('students', 'students-conflicts.xlsx');
      const res = await commit(batch.id, 'create-and-update').expect(200);
      expect(res.body).toMatchObject({ created: 1, updated: 1, skipped: 1 });

      const after = await prisma.student.findUniqueOrThrow({
        where: { id: existing },
        include: { user: true, enrollments: true },
      });
      expect(after.firstName).toBe('Aminat');
      expect(after.homeAddress).toBe('5 New Road, Agbara');
      expect(after.user.passwordHash).toBe(before.user.passwordHash);
      expect(after.user.mustChangePassword).toBe(before.user.mustChangePassword);
      expect(after.enrollments.map((e) => e.classId)).toEqual([jss1.id]);
      const updated = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'student.updated' },
      });
      expect(updated.after).toMatchObject({ firstName: 'Aminat' });

      // Only the created student has login details.
      const zip = await downloadZip(batch.id).expect(200);
      const { list } = await credentialsFromZip(zip.body as Buffer);
      expect(list.map((c) => c.loginId)).toEqual(['ADM-0033']);
    });

    it('update mode enrolls a matched student who has no class this session', async () => {
      const existing = await importOne('FX/0031', 'ADM-0031');
      const batch = await stage('students', 'students-conflicts.xlsx');
      await commit(batch.id, 'create-and-update').expect(200);
      const enrollment = await prisma.enrollment.findFirstOrThrow({
        where: { studentId: existing },
      });
      expect(enrollment.classId).toBe(primary3.id);
    });

    it('create-only skips update rows; a file with nothing to write is refused', async () => {
      await importOne('FX/0031', 'ADM-0031');
      const batch = await stage('students', 'students-conflicts.xlsx');
      const res = await commit(batch.id, 'create-only').expect(200);
      expect(res.body).toMatchObject({ created: 2, updated: 0, skipped: 1 });

      const bad = await upload(
        'students',
        await workbookWith('Students', [STUDENT_HEADERS, ['X', 'Y', 'Ada']]),
      ).expect(201);
      const nothing = await commit((bad.body as { id: string }).id).expect(409);
      expect(nothing.body.error.code).toBe('IMPORT_NOTHING_TO_COMMIT');
    });

    it('skips rows whose identifiers were taken after staging', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      await importOne('FX/0001', 'OTHER-1');
      const res = await commit(batch.id).expect(200);
      expect(res.body).toMatchObject({ created: 5, skipped: 1 });
      const [first] = await rows(batch.id);
      expect(first).toMatchObject({
        outcome: 'skipped',
        status: 'invalid',
        errors: [{ column: 'Student ID', message: 'Taken since the file was checked.' }],
      });
    });

    it('skips rows whose class or department was deleted after staging (ADR-0025)', async () => {
      const batch = await stage('students', 'students-clean.xlsx');
      await prisma.schoolClass.delete({ where: { id: primary3.id } });
      await prisma.department.delete({ where: { id: science.id } });
      const res = await commit(batch.id).expect(200);
      expect(res.body).toMatchObject({ created: 4, skipped: 2 });
      const all = await rows(batch.id);
      expect(all[2]).toMatchObject({
        outcome: 'skipped',
        errors: [{ column: 'Class', message: 'Primary 3 was deleted after the file was checked.' }],
      });
      expect(all[3]).toMatchObject({
        outcome: 'skipped',
        errors: [
          {
            column: 'Department',
            message: 'The department was deleted after the file was checked.',
          },
        ],
      });
    });

    it('commits teachers; the Teacher ID logs in', async () => {
      const batch = await stage('teachers', 'teachers-mixed.xlsx');
      const res = await commit(batch.id).expect(200);
      expect(res.body).toMatchObject({ created: 3, skipped: 2 });
      const teachers = await prisma.teacher.findMany({ include: { user: true } });
      expect(teachers.map((t) => t.user.loginId).sort()).toEqual(['ASA/T/103', 'T101', 'T102']);
      const { list } = await credentialsFromZip(
        (await downloadZip(batch.id).expect(200)).body as Buffer,
      );
      const t102 = list.find((c) => c.loginId === 'T102')!;
      expect(t102).toMatchObject({ name: 'Bola Ahmed', className: '' });
      await api(app)
        .post('/auth/login')
        .send({ loginId: 't102', password: t102.password })
        .expect(200);
    });

    it('never logs a generated password', async () => {
      const spies = (['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const).map((m) =>
        jest.spyOn(Logger.prototype, m),
      );
      try {
        const batch = await stage('students', 'students-clean.xlsx');
        await commit(batch.id).expect(200);
        const zip = await downloadZip(batch.id).expect(200);
        await downloadZip(batch.id).expect(410);
        const { list } = await credentialsFromZip(zip.body as Buffer);
        const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
        for (const c of list) expect(logged).not.toContain(c.password);
      } finally {
        for (const spy of spies) spy.mockRestore();
      }
    });

    it('imports.expire marks old staged batches EXPIRED and clears every old batch’s rows', async () => {
      const staged = await stage('students', 'students-clean.xlsx');
      const committed = await stage('teachers', 'teachers-mixed.xlsx');
      await commit(committed.id).expect(200);
      const fresh = await stage('students', 'students-errors.xlsx');
      await prisma.importBatch.updateMany({
        where: { id: { in: [staged.id, committed.id] } },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await prisma.idempotencyKey.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

      const processor = new MaintenanceProcessor(
        prisma,
        redis,
        app.get(JobQueue),
        app.get(IdempotencyService),
        app.get(FileStorage),
        app.get(SmsService),
      );
      const result = await processor.process({ name: 'imports.expire' });
      expect(result).toEqual({ expired: 1, cleared: 1, idempotencyKeys: 1 });

      const after = await prisma.importBatch.findMany({ orderBy: { createdAt: 'asc' } });
      expect(after.map((b) => [b.status, b.rows === null])).toEqual([
        ['EXPIRED', true],
        ['COMMITTED', true],
        ['STAGED', false],
      ]);
      expect(after[1]!.commitResult).toMatchObject({ created: 3 });
      expect(fresh.id).toBe(after[2]!.id);
      expect(await expireImportBatches(prisma)).toEqual({ expired: 0, cleared: 0 });
    });

    (process.env.IMPORT_PERF ? it : it.skip)(
      'timing: 1,500 students staged and committed',
      async () => {
        const many = [
          STUDENT_HEADERS,
          ...Array.from({ length: 1500 }, (_, i) => [
            `P/${i}`,
            `PADM-${i}`,
            'Ada',
            '',
            `Obi${'abcdefghij'[i % 10]}`,
            '01/02/2014',
            `0803${String(2000000 + i)}`,
            'JSS1 A',
            '',
            '1 Road',
            'Ogun',
            'Day',
          ]),
        ];
        const t0 = Date.now();
        const res = await upload('students', await workbookWith('Students', many)).expect(201);
        const t1 = Date.now();
        const result = await commit((res.body as { id: string }).id).expect(200);
        const t2 = Date.now();
        expect(result.body.created).toBe(1500);
        process.stdout.write(`BE-3 timing: stage ${t1 - t0} ms, commit ${t2 - t1} ms\n`);
      },
      300_000,
    );
  });

  /** A student created directly (not through the import), not enrolled. */
  async function importOne(studentNumber: string, admissionNumber: string): Promise<string> {
    const user = await createUser(prisma, { role: 'STUDENT', loginId: admissionNumber });
    const row = await prisma.student.create({
      data: {
        userId: user.id,
        studentNumber,
        admissionNumber,
        firstName: 'Old',
        lastName: 'Name',
        dateOfBirth: new Date('2013-01-01T00:00:00Z'),
        parentPhone: '+2348039999999',
        homeAddress: 'Old address',
        stateOfOrigin: 'Ogun',
      },
    });
    return row.id;
  }
});
