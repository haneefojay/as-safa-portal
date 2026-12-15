import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import request from 'supertest';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { ParentLinkService } from '../src/modules/parent-links/parent-link.service';
import { StudentResultsService } from '../src/modules/report-cards/student-results.service';
import { createTestApp } from './utils/create-test-app';
import { createSession, createUser } from './utils/fixtures';
import { api, binary, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';
import { type CompleteClass, createCompleteClass } from './utils/results';

const JPEG_URI = /^data:image\/jpeg;base64,/;

const portrait = () =>
  sharp({ create: { width: 600, height: 800, channels: 3, background: '#6a8caf' } })
    .png()
    .toBuffer();

interface CardBody {
  photo: string | null;
}

interface ReviewBody {
  status: string;
  blockers: unknown[];
  photosShown: boolean;
  students: { lastName: string; studentId: string; hasPhoto: boolean }[];
}

describe('student photos on report cards (ADR-0023)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let links: ParentLinkService;
  let studentResults: StudentResultsService;
  let adminCookie: string;
  let termId: string;
  let c: CompleteClass;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    links = app.get(ParentLinkService);
    studentResults = app.get(StudentResultsService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    termId = session.termIds[0]!;
    const admin = await createUser(prisma, { role: 'ADMIN' });
    adminCookie = await login(app, admin.loginId, admin.password);
    c = await createCompleteClass(prisma, {
      sessionId: session.id,
      termId,
      enteredBy: admin,
      size: 2,
      firstNames: ['Amina', 'Bola'],
    });
    await uploadPhoto(c.students[0]!.studentId);
  });

  afterAll(async () => {
    await app.close();
  });

  const uploadPhoto = async (studentId: string) =>
    api(app, adminCookie)
      .put(`/students/${studentId}/photo`)
      .attach('photo', await portrait(), { filename: 'amina.png', contentType: 'image/png' })
      .expect(200);

  const showPhotos = (on: boolean) =>
    api(app, adminCookie).patch('/settings').send({ 'reportCard.showPhoto': on }).expect(200);

  const review = async () =>
    (await api(app, adminCookie).get(`/classes/${c.classId}/terms/${termId}/review`).expect(200))
      .body as ReviewBody;

  const adminCard = async (n: number) =>
    (
      await api(app, adminCookie)
        .get(`/report-cards/${c.students[n]!.enrollmentId}/${termId}`)
        .expect(200)
    ).body as CardBody;

  const adminPdf = async (n: number) =>
    (
      await api(app, adminCookie)
        .get(`/report-cards/${c.students[n]!.enrollmentId}/${termId}/pdf`)
        .buffer(true)
        .parse(binary)
        .expect(200)
    ).body as Buffer;

  /** Whether a PDF embeds a JPEG (the photo is the only one on a card). */
  const hasJpeg = (pdf: Buffer) => /\/DCTDecode/.test(pdf.toString('latin1'));

  const publish = () =>
    api(app, adminCookie)
      .post(`/classes/${c.classId}/terms/${termId}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);

  const parentCard = async (n: number) => {
    const enrollmentId = c.students[n]!.enrollmentId;
    const token = await prisma.$transaction(
      async (tx) => (await links.rotate(tx, enrollmentId, termId)).token,
    );
    return (await request(app.getHttpServer()).get(`/api/v1/public/results/${token}`).expect(200))
      .body as CardBody;
  };

  const studentCard = async (n: number) => {
    const student = await prisma.student.findUniqueOrThrow({
      where: { id: c.students[n]!.studentId },
      select: { userId: true },
    });
    return studentResults.get(
      { userId: student.userId, role: 'STUDENT', mustChangePassword: false, sessionHash: 'x' },
      termId,
    );
  };

  it('is off by default: no photo on the card or the PDF, and the review lists nobody', async () => {
    const r = await review();
    expect(r.photosShown).toBe(false);
    expect((await adminCard(0)).photo).toBeNull();
    expect(hasJpeg(await adminPdf(0))).toBe(false);
  });

  it('never blocks publishing and is never stored in the published snapshot', async () => {
    await showPhotos(true);
    const r = await review();
    expect(r.photosShown).toBe(true);
    expect(r.blockers).toEqual([]);
    expect(r.status).toBe('READY');
    expect(r.students.map((s) => s.hasPhoto)).toEqual([true, false]);

    await publish();
    const snapshots = await prisma.reportCardSnapshot.findMany({ select: { payload: true } });
    expect(snapshots).toHaveLength(2);
    for (const { payload } of snapshots) expect((payload as unknown as CardBody).photo).toBeNull();
  });

  it('shows the current photo on every published card, and takes it off at once', async () => {
    await showPhotos(true);
    await publish();

    expect((await adminCard(0)).photo).toMatch(JPEG_URI);
    expect((await adminCard(1)).photo).toBeNull();
    expect((await parentCard(0)).photo).toMatch(JPEG_URI);
    expect((await studentCard(0)).photo).toMatch(JPEG_URI);
    expect(hasJpeg(await adminPdf(0))).toBe(true);
    expect(hasJpeg(await adminPdf(1))).toBe(false);

    // Removing the photo: off the published card, the parent page and the cached PDF.
    await api(app, adminCookie).delete(`/students/${c.students[0]!.studentId}/photo`).expect(204);
    expect((await adminCard(0)).photo).toBeNull();
    expect((await parentCard(0)).photo).toBeNull();
    expect(hasJpeg(await adminPdf(0))).toBe(false);

    // Turning the setting off hides a photo that is on file.
    await uploadPhoto(c.students[0]!.studentId);
    expect((await adminCard(0)).photo).toMatch(JPEG_URI);
    await showPhotos(false);
    expect((await adminCard(0)).photo).toBeNull();
    expect((await studentCard(0)).photo).toBeNull();
    expect(hasJpeg(await adminPdf(0))).toBe(false);
  });
});
