import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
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
  setHeadSignature,
  type TestUser,
} from './utils/fixtures';
import { api, binary, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';
import { type CompleteClass, createCompleteClass } from './utils/results';

/** A black stroke on white, as a phone photo of a signature would be (after cleaning). */
const drawnSignature = () =>
  sharp({ create: { width: 400, height: 160, channels: 3, background: '#fff' } })
    .composite([
      {
        input: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160">' +
            '<path d="M20 120 C80 20 140 140 200 60 S320 20 380 110" stroke="#000" ' +
            'stroke-width="6" fill="none"/></svg>',
        ),
      },
    ])
    .png()
    .toBuffer();

const blankImage = () =>
  sharp({ create: { width: 300, height: 100, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();

const TRAITS = {
  punctuality: 8,
  neatness: 7,
  honesty: 9,
  cooperation: 8,
  attentiveness: 6,
  leadership: 7,
};

describe('report card template: conduct, signatures and publish blockers (Dec 2026)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let classTeacher: TestUser & { teacherId: string };
  let ctCookie: string;
  let subjectCookie: string;
  let adminCookie: string;
  let ctx: {
    sessionId: string;
    classId: string;
    termIds: string[];
    enrollments: string[];
    outsider: string;
  };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    const jss2 = await createClass(prisma, { name: 'JSS2 A', level: 'JSS', sortOrder: 20 });
    const other = await createClass(prisma, { name: 'JSS3', level: 'JSS', sortOrder: 30 });
    const math = await createSubject(prisma, 'Mathematics');
    await addClassSubjects(prisma, jss2.id, session.id, [math.id]);
    const enrollments = [];
    for (const lastName of ['Adewale', 'Bello']) {
      const s = await createStudentUser(prisma, { lastName });
      enrollments.push(
        await enroll(prisma, { studentId: s.studentId, sessionId: session.id, classId: jss2.id }),
      );
    }
    const outsiderStudent = await createStudentUser(prisma);
    const outsider = await enroll(prisma, {
      studentId: outsiderStudent.studentId,
      sessionId: session.id,
      classId: other.id,
    });
    classTeacher = await createTeacherUser(prisma, { signature: false });
    await createClassTeacher(prisma, {
      teacherId: classTeacher.teacherId,
      classId: jss2.id,
      sessionId: session.id,
    });
    const subjectTeacher = await createTeacherUser(prisma);
    await createTeachingAssignment(prisma, {
      teacherId: subjectTeacher.teacherId,
      classId: jss2.id,
      subjectId: math.id,
      sessionId: session.id,
    });
    const admin = await createUser(prisma, { role: 'ADMIN' });
    ctCookie = await login(app, classTeacher.loginId, classTeacher.password);
    subjectCookie = await login(app, subjectTeacher.loginId, subjectTeacher.password);
    adminCookie = await login(app, admin.loginId, admin.password);
    ctx = {
      sessionId: session.id,
      classId: jss2.id,
      termIds: session.termIds,
      enrollments,
      outsider,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  describe('conduct (attendance and affective domain)', () => {
    const path = (termId = ctx.termIds[0]) => `/classes/${ctx.classId}/terms/${termId}/conduct`;
    const row = (enrollmentId: string, extra: Record<string, unknown> = {}) => ({
      enrollmentId,
      daysPresent: 58,
      ...TRAITS,
      ...extra,
    });

    it('lets the class teacher enter it, audited, and shows it to Admins read-only', async () => {
      const empty = await api(app, ctCookie).get(path()).expect(200);
      expect(empty.body).toMatchObject({
        className: 'JSS2 A',
        daysOpened: 60,
        locked: false,
        canEdit: true,
        completion: { complete: 0, total: 2 },
      });
      expect(empty.body.rows[0]).toMatchObject({ daysPresent: null, punctuality: null });

      const saved = await api(app, ctCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!), row(ctx.enrollments[1]!, { leadership: null })] })
        .expect(200);
      expect(saved.body.changed).toBe(2);

      const admin = await api(app, adminCookie).get(path()).expect(200);
      expect(admin.body).toMatchObject({ canEdit: false, completion: { complete: 1, total: 2 } });
      expect(admin.body.rows[0]).toMatchObject({ daysPresent: 58, ...TRAITS, complete: true });

      const audit = await prisma.auditLog.findMany({ where: { action: 'conduct.changed' } });
      expect(audit).toHaveLength(2);
      expect(audit[0]!.after).toMatchObject({ daysPresent: 58 });

      // Saving the same values again changes nothing and audits nothing.
      const rows = admin.body.rows as Array<{ enrollmentId: string; conductAt: string }>;
      const again = await api(app, ctCookie)
        .put(path())
        .send({ rows: [{ ...row(rows[0]!.enrollmentId), updatedAt: rows[0]!.conductAt }] })
        .expect(200);
      expect(again.body.changed).toBe(0);
      expect(await prisma.auditLog.count({ where: { action: 'conduct.changed' } })).toBe(2);
    });

    it('is 404 for other teachers and refuses Admins writing it', async () => {
      await api(app, subjectCookie).get(path()).expect(404);
      await api(app, subjectCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!)] })
        .expect(404);
      await api(app, adminCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!)] })
        .expect(403);
    });

    it('validates traits, days present against days opened, and students of the class', async () => {
      const trait = await api(app, ctCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!, { honesty: 11 })] })
        .expect(400);
      expect(trait.body.error.code).toBe('VALIDATION_FAILED');

      const days = await api(app, ctCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!, { daysPresent: 61 })] })
        .expect(400);
      expect(JSON.stringify(days.body.error.details)).toMatch(/60/);

      await api(app, ctCookie)
        .put(path())
        .send({ rows: [row(ctx.outsider)] })
        .expect(400);
      expect(await prisma.auditLog.count({ where: { action: 'conduct.changed' } })).toBe(0);
    });

    it('is 409 for a row changed since it was read, and 423 outside the active term', async () => {
      const first = await api(app, ctCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!)] })
        .expect(200);
      const rows = first.body.rows as Array<{ enrollmentId: string; conductAt: string }>;
      const at = rows.find((r) => r.enrollmentId === ctx.enrollments[0])!.conductAt;
      await api(app, ctCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!, { daysPresent: 50, updatedAt: at })] })
        .expect(200);
      const stale = await api(app, ctCookie)
        .put(path())
        .send({ rows: [row(ctx.enrollments[0]!, { daysPresent: 40, updatedAt: at })] })
        .expect(409);
      expect(stale.body.error.code).toBe('STALE_ROW');

      const locked = await api(app, ctCookie)
        .put(path(ctx.termIds[1]))
        .send({ rows: [row(ctx.enrollments[0]!)] })
        .expect(423);
      expect(locked.body.error.code).toBe('RESULTS_LOCKED');
    });
  });

  describe('days school opened on the term', () => {
    it('is set by an Admin and validated', async () => {
      const termId = ctx.termIds[1]!;
      const res = await api(app, adminCookie)
        .patch(`/terms/${termId}`)
        .send({ daysOpened: 64 })
        .expect(200);
      expect(res.body.daysOpened).toBe(64);
      await api(app, adminCookie).patch(`/terms/${termId}`).send({ daysOpened: 0 }).expect(400);
      await api(app, adminCookie).patch(`/terms/${termId}`).send({ daysOpened: 400 }).expect(400);
      const cleared = await api(app, adminCookie)
        .patch(`/terms/${termId}`)
        .send({ daysOpened: null })
        .expect(200);
      expect(cleared.body.daysOpened).toBeNull();
    });
  });

  describe('signatures', () => {
    it('lets a teacher draw their own, cleaned to a small PNG, and audits it', async () => {
      await api(app, ctCookie).get('/me/signature/image').expect(404);
      const res = await api(app, ctCookie)
        .put('/me/signature')
        .attach('signature', await drawnSignature(), {
          filename: 'signature.png',
          contentType: 'image/png',
        })
        .expect(200);
      expect(res.body).toMatchObject({ hasSignature: true, updatedAt: expect.any(String) });

      const image = await api(app, ctCookie)
        .get('/me/signature/image')
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(image.headers['content-type']).toBe('image/png');
      expect(image.headers['cache-control']).toMatch(/no-store/);
      const meta = await sharp(image.body as Buffer).metadata();
      expect(meta.width).toBeLessThanOrEqual(600);
      expect(meta.height).toBeLessThanOrEqual(200);

      const audit = await prisma.auditLog.findMany({ where: { action: 'signature.changed' } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ entityId: classTeacher.teacherId });
      expect(JSON.stringify(audit[0]!.meta)).not.toMatch(/base64|png/i);
    });

    it('rejects a blank drawing and a file that is not an image', async () => {
      const blank = await api(app, ctCookie)
        .put('/me/signature')
        .attach('signature', await blankImage(), { filename: 's.png', contentType: 'image/png' })
        .expect(400);
      expect(blank.body.error.code).toBe('INVALID_FILE');
      await api(app, ctCookie)
        .put('/me/signature')
        .attach('signature', Buffer.from('<svg/>'), { filename: 's.png', contentType: 'image/png' })
        .expect(400);
      await api(app, ctCookie).put('/me/signature').expect(400);
    });

    it("lets an Admin upload a teacher's signature; teachers cannot reach others'", async () => {
      const path = `/teachers/${classTeacher.teacherId}/signature`;
      await api(app, adminCookie)
        .put(path)
        .attach('signature', await drawnSignature(), {
          filename: 's.png',
          contentType: 'image/png',
        })
        .expect(200);
      await api(app, adminCookie).get(`${path}/image`).buffer(true).parse(binary).expect(200);
      await api(app, subjectCookie).get(`${path}/image`).expect(403);
      await api(app, adminCookie)
        .put(`/teachers/${randomUUID()}/signature`)
        .attach('signature', await drawnSignature(), {
          filename: 's.png',
          contentType: 'image/png',
        })
        .expect(404);
      const teacher = await api(app, adminCookie)
        .get(`/teachers/${classTeacher.teacherId}`)
        .expect(200);
      expect(teacher.body.signatureUpdatedAt).toEqual(expect.any(String));
    });

    it("keeps the head's signature in Settings, for Admins only", async () => {
      await setHeadSignature(prisma, false);
      const none = await api(app, adminCookie).get('/settings/head-signature').expect(200);
      expect(none.body).toEqual({ hasSignature: false, updatedAt: null });
      await api(app, adminCookie).get('/settings/head-signature/image').expect(404);
      await api(app, ctCookie).get('/settings/head-signature').expect(403);
      await api(app, ctCookie)
        .put('/settings/head-signature')
        .attach('signature', await drawnSignature(), {
          filename: 's.png',
          contentType: 'image/png',
        })
        .expect(403);

      const res = await api(app, adminCookie)
        .put('/settings/head-signature')
        .attach('signature', await drawnSignature(), {
          filename: 's.png',
          contentType: 'image/png',
        })
        .expect(200);
      expect(res.body.hasSignature).toBe(true);
      await api(app, adminCookie)
        .get('/settings/head-signature/image')
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(
        await prisma.auditLog.count({
          where: { action: 'signature.changed', entityId: 'reportCard.headSignatureKey' },
        }),
      ).toBe(1);
    });
  });

  describe('publish blockers', () => {
    let c: CompleteClass;
    let termId: string;

    beforeEach(async () => {
      termId = ctx.termIds[0]!;
      const admin = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
      c = await createCompleteClass(prisma, {
        sessionId: ctx.sessionId,
        termId,
        enteredBy: { id: admin.id, role: 'ADMIN', loginId: admin.loginId, password: '' },
        size: 2,
        subjects: 1,
      });
    });

    const publish = (body: Record<string, unknown> = { notifyParents: false }) =>
      api(app, adminCookie)
        .post(`/classes/${c.classId}/terms/${termId}/publish`)
        .set('Idempotency-Key', randomUUID())
        .send(body);
    const forced = {
      notifyParents: false,
      force: true,
      forceReason: 'The head asked us to publish today.',
    };
    const review = async () =>
      (await api(app, adminCookie).get(`/classes/${c.classId}/terms/${termId}/review`).expect(200))
        .body as { status: string; blockers: Array<{ code: string; message: string }> };

    const expectBlocked = async (code: string, message: RegExp) => {
      const r = await review();
      expect(r.status).not.toBe('READY');
      expect(r.blockers).toEqual([{ code, message: expect.stringMatching(message) }]);
      const res = await publish(forced).expect(409);
      expect(res.body.error.code).toBe('RESULTS_INCOMPLETE');
      expect(res.body.error.details).toEqual([
        { path: ['blockers', code], message: expect.stringMatching(message) },
      ]);
      expect(await prisma.reportCardSnapshot.count()).toBe(0);
    };

    it('blocks, even when forced, until the days school opened are set', async () => {
      await prisma.term.update({ where: { id: termId }, data: { daysOpened: null } });
      await expectBlocked('DAYS_OPENED_MISSING', /days school opened/);
    });

    it('blocks without a class teacher, or with one who has not signed', async () => {
      // A class teacher whose role has ended still signs (they wrote the remarks); only a class
      // that never had one is blocked for it.
      const assignment = await prisma.classTeacherAssignment.findFirstOrThrow({
        where: { classId: c.classId },
      });
      await prisma.teacher.update({
        where: { id: assignment.teacherId },
        data: { signatureKey: null, signatureUpdatedAt: null },
      });
      await expectBlocked('CLASS_TEACHER_SIGNATURE_MISSING', /has not added a signature/);
      await prisma.classTeacherAssignment.update({
        where: { id: assignment.id },
        data: { endedAt: new Date() },
      });
      await expectBlocked('CLASS_TEACHER_SIGNATURE_MISSING', /has not added a signature/);
      await prisma.classTeacherAssignment.delete({ where: { id: assignment.id } });
      await expectBlocked('NO_CLASS_TEACHER', /Assign a class teacher/);
    });

    it("blocks without the head's signature", async () => {
      await setHeadSignature(prisma, false);
      await expectBlocked('HEAD_SIGNATURE_MISSING', /Head Teacher's signature/);
    });

    it('blocks when days present exceed the days school opened', async () => {
      await api(app, adminCookie).patch(`/terms/${termId}`).send({ daysOpened: 50 }).expect(200);
      await expectBlocked('DAYS_PRESENT_EXCEED_OPENED', /2 students.*50 days/);
    });

    it('lists missing conduct per student; forcing with a reason publishes, signatures frozen', async () => {
      await prisma.termComment.update({
        where: { enrollmentId_termId: { enrollmentId: c.students[0]!.enrollmentId, termId } },
        data: { leadership: null },
      });
      const r = (
        await api(app, adminCookie).get(`/classes/${c.classId}/terms/${termId}/review`).expect(200)
      ).body as {
        status: string;
        blockers: unknown[];
        conduct: { complete: number; total: number };
      };
      expect(r).toMatchObject({ blockers: [], conduct: { complete: 1, total: 2 } });
      expect(r.status).not.toBe('READY');

      const refused = await publish().expect(409);
      expect(JSON.stringify(refused.body.error.details)).toMatch(/conduct and attendance/);
      await publish(forced).expect(200);

      const snapshot = await prisma.reportCardSnapshot.findFirstOrThrow({
        where: { enrollmentId: c.students[1]!.enrollmentId },
      });
      const payload = snapshot.payload as {
        schemaVersion: number;
        signatures: { classTeacher: { image: string } | null; head: { image: string | null } };
        attendance: { opened: number; present: number; absent: number };
      };
      expect(payload.schemaVersion).toBe(2);
      expect(payload.signatures.classTeacher?.image).toMatch(/^data:image\/png;base64,/);
      expect(payload.signatures.head.image).toMatch(/^data:image\/png;base64,/);
      expect(payload.attendance).toEqual({ opened: 60, present: 55, absent: 5 });
    });
  });
});
