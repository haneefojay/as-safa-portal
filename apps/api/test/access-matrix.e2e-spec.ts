import { randomInt } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import request from 'supertest';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import { createStudentUser, createTeacherUser, createUser } from './utils/fixtures';
import { api, CSRF, sessionCookieFrom } from './utils/http';
import { resetDatabase } from './utils/reset-database';

/**
 * ADR-0017 access matrix: every protected BE-1 endpoint as every role. `ok` means the role
 * got past authentication, authorisation and scope (any status but 401/403/404); `403` is a
 * role refusal; `404` is out of scope (never confirm existence); `401` is no session.
 */
type Actor = 'anonymous' | 'student' | 'otherStudent' | 'teacher' | 'admin' | 'superAdmin';
type Expect = 'ok' | 401 | 403 | 404;
const ACTORS: Actor[] = ['anonymous', 'student', 'otherStudent', 'teacher', 'admin', 'superAdmin'];

interface Ids {
  ownStudent: string;
  victimStudent: string;
  victimTeacher: string;
  victimAdmin: string;
}

interface Row {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: (ids: Ids) => string;
  body?: object;
  upload?: boolean;
  expect: Partial<Record<Actor, Expect>> & { default: Expect };
}

const ADMINS_ONLY = { admin: 'ok', superAdmin: 'ok', default: 403 } as const;
const SUPER_ONLY = { superAdmin: 'ok', default: 403 } as const;
const LOGGED_IN = { default: 'ok' } as const;

const studentBody = (n: number) => ({
  studentNumber: `MX-${n}`,
  admissionNumber: `MX/ADM/${n}`,
  firstName: 'Matrix',
  lastName: 'Student',
  dateOfBirth: '2013-01-15',
  parentPhone: '08031112222',
  homeAddress: '1 Test Road, Igbesa',
  stateOfOrigin: 'Ogun',
});

const placeholderIds: Ids = {
  ownStudent: ':ownStudent',
  victimStudent: ':student',
  victimTeacher: ':teacher',
  victimAdmin: ':admin',
};

const ROWS: Row[] = [
  { method: 'get', path: () => '/auth/me', expect: LOGGED_IN },
  {
    method: 'post',
    path: () => '/auth/change-password',
    body: { currentPassword: 'x', newPassword: 'short', confirmPassword: 'short' },
    expect: LOGGED_IN,
  },
  { method: 'get', path: () => '/audit-logs', expect: ADMINS_ONLY },

  { method: 'get', path: () => '/admins', expect: SUPER_ONLY },
  {
    method: 'post',
    path: () => '/admins',
    body: { username: 'matrix.admin', displayName: 'Matrix' },
    expect: SUPER_ONLY,
  },
  {
    method: 'patch',
    path: (ids) => `/admins/${ids.victimAdmin}`,
    body: { displayName: 'Renamed' },
    expect: SUPER_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/admins/${ids.victimAdmin}/reset-password`,
    expect: SUPER_ONLY,
  },
  { method: 'post', path: (ids) => `/admins/${ids.victimAdmin}/revoke`, expect: SUPER_ONLY },
  { method: 'post', path: (ids) => `/admins/${ids.victimAdmin}/restore`, expect: SUPER_ONLY },

  { method: 'get', path: () => '/students', expect: ADMINS_ONLY },
  { method: 'post', path: () => '/students', body: studentBody(1), expect: ADMINS_ONLY },
  { method: 'get', path: (ids) => `/students/${ids.victimStudent}`, expect: ADMINS_ONLY },
  {
    method: 'patch',
    path: (ids) => `/students/${ids.victimStudent}`,
    body: { homeAddress: '2 New Road' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/reset-password`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/clear-lockout`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/deactivate`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/students/${ids.victimStudent}/reactivate`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'put',
    path: (ids) => `/students/${ids.victimStudent}/photo`,
    upload: true,
    expect: ADMINS_ONLY,
  },
  { method: 'delete', path: (ids) => `/students/${ids.victimStudent}/photo`, expect: ADMINS_ONLY },
  {
    method: 'get',
    path: (ids) => `/students/${ids.ownStudent}/photo`,
    expect: { student: 'ok', otherStudent: 404, admin: 'ok', superAdmin: 'ok', default: 403 },
  },
  {
    method: 'get',
    path: () => '/me/student',
    expect: { student: 'ok', otherStudent: 'ok', default: 403 },
  },

  { method: 'get', path: () => '/teachers', expect: ADMINS_ONLY },
  {
    method: 'post',
    path: () => '/teachers',
    body: {
      teacherNumber: 'MX-T1',
      firstName: 'Matrix',
      lastName: 'Teacher',
      phone: '08059998888',
    },
    expect: ADMINS_ONLY,
  },
  { method: 'get', path: (ids) => `/teachers/${ids.victimTeacher}`, expect: ADMINS_ONLY },
  {
    method: 'patch',
    path: (ids) => `/teachers/${ids.victimTeacher}`,
    body: { lastName: 'Renamed' },
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/teachers/${ids.victimTeacher}/reset-password`,
    expect: ADMINS_ONLY,
  },
  {
    method: 'post',
    path: (ids) => `/teachers/${ids.victimTeacher}/clear-lockout`,
    expect: ADMINS_ONLY,
  },
  { method: 'post', path: (ids) => `/teachers/${ids.victimTeacher}/revoke`, expect: ADMINS_ONLY },
  { method: 'post', path: (ids) => `/teachers/${ids.victimTeacher}/restore`, expect: ADMINS_ONLY },
  { method: 'get', path: () => '/me/teacher', expect: { teacher: 'ok', default: 403 } },

  { method: 'post', path: () => '/auth/logout', expect: LOGGED_IN },
];

describe('access matrix (BE-1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let ids: Ids;
  let photo: Buffer;
  const credentials = new Map<Actor, { loginId: string; password: string }>();

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    await resetDatabase(prisma);
    await redis.client.flushdb();
    photo = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#036' } })
      .png()
      .toBuffer();

    const student = await createStudentUser(prisma);
    const otherStudent = await createStudentUser(prisma);
    const teacher = await createTeacherUser(prisma);
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    const victimStudent = await createStudentUser(prisma);
    const victimTeacher = await createTeacherUser(prisma);
    const victimAdmin = await createUser(prisma, { role: 'ADMIN' });
    for (const [actor, user] of [
      ['student', student],
      ['otherStudent', otherStudent],
      ['teacher', teacher],
      ['admin', admin],
      ['superAdmin', superAdmin],
    ] as const) {
      credentials.set(actor, user);
    }
    ids = {
      ownStudent: student.studentId,
      victimStudent: victimStudent.studentId,
      victimTeacher: victimTeacher.teacherId,
      victimAdmin: victimAdmin.id,
    };
    const adminCookie = await loginAs('admin');
    await api(app, adminCookie)
      .put(`/students/${ids.ownStudent}/photo`)
      .attach('photo', photo, { filename: 'p.png', contentType: 'image/png' })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  /** A fresh session for each check, from a random IP so the login IP limit never trips. */
  async function loginAs(actor: Actor): Promise<string | undefined> {
    const user = credentials.get(actor);
    if (!user) return undefined;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set(CSRF)
      .set('X-Forwarded-For', `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}`)
      .send(user)
      .expect(200);
    return sessionCookieFrom(res);
  }

  const cases = ROWS.flatMap((row) =>
    ACTORS.map((actor) => {
      const expected: Expect =
        actor === 'anonymous' ? 401 : (row.expect[actor] ?? row.expect.default);
      return {
        row,
        actor,
        expected,
        name: `${row.method.toUpperCase()} ${row.path(placeholderIds)} as ${actor} → ${expected}`,
      };
    }),
  );

  it.each(cases)('$name', async ({ row, actor, expected }) => {
    const cookie = await loginAs(actor);
    let req = api(app, cookie)[row.method](row.path(ids));
    if (row.upload)
      req = req.attach('photo', photo, { filename: 'p.png', contentType: 'image/png' });
    else if (row.body) req = req.send(row.body);
    const res = await req;

    if (expected === 'ok') {
      expect([401, 403, 404]).not.toContain(res.status);
    } else {
      expect(res.status).toBe(expected);
    }
  });

  it('every BE-1 route is in the matrix', () => {
    // Keep in step with app.routes.spec.ts: a new route must be added above.
    expect(ROWS).toHaveLength(31);
  });
});
