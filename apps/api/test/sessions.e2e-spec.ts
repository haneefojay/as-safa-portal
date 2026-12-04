import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import { createUser } from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

interface TermBody {
  id: string;
  number: number;
  name: string;
  isActive: boolean;
}

describe('sessions and terms (BE-2.1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let cookie: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
  });

  afterAll(async () => {
    await app.close();
  });

  const createSession = (body: object = {}) =>
    api(app, cookie)
      .post('/sessions')
      .send({ name: '2026/2027', startDate: '2026-09-01', endDate: '2027-07-31', ...body });

  async function sessionWithDatedTerms() {
    const res = await createSession().expect(201);
    const terms = res.body.terms as TermBody[];
    await api(app, cookie)
      .patch(`/terms/${terms[0]!.id}`)
      .send({ startDate: '2026-09-07', endDate: '2026-12-11', nextTermBegins: '2027-01-04' })
      .expect(200);
    await api(app, cookie)
      .patch(`/terms/${terms[1]!.id}`)
      .send({ startDate: '2027-01-04', endDate: '2027-04-01' })
      .expect(200);
    return { sessionId: res.body.id as string, terms };
  }

  it('creates a session with First, Second and Third Term and no dates', async () => {
    const res = await createSession().expect(201);
    expect(res.body).toMatchObject({ name: '2026/2027', status: 'UPCOMING' });
    expect(res.body.terms).toEqual([
      expect.objectContaining({ number: 1, name: 'First Term', startDate: null, isActive: false }),
      expect.objectContaining({ number: 2, name: 'Second Term', endDate: null }),
      expect.objectContaining({ number: 3, name: 'Third Term', nextTermBegins: null }),
    ]);
    const list = await api(app, cookie).get('/sessions').expect(200);
    expect(list.body).toMatchObject({ total: 1, items: [{ name: '2026/2027' }] });
  });

  it('validates the session name, dates and duplicates', async () => {
    const bad = await createSession({ name: '2026/2028' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    await createSession({ name: '2026-2027' }).expect(400);
    await createSession({ startDate: '2027-08-01' }).expect(400);
    await createSession().expect(201);
    const dup = await createSession().expect(409);
    expect(dup.body.error.code).toBe('DUPLICATE_FIELD');
  });

  it('rejects term dates that overlap, fall outside the session or are reversed', async () => {
    const { terms, sessionId } = await sessionWithDatedTerms();
    const overlap = await api(app, cookie)
      .patch(`/terms/${terms[2]!.id}`)
      .send({ startDate: '2027-03-20', endDate: '2027-07-20' })
      .expect(400);
    expect(overlap.body.error.message).toBe('Overlaps Second Term.');
    await api(app, cookie)
      .patch(`/terms/${terms[2]!.id}`)
      .send({ startDate: '2027-04-20', endDate: '2027-08-20' })
      .expect(400);
    await api(app, cookie)
      .patch(`/terms/${terms[2]!.id}`)
      .send({ startDate: '2027-07-20', endDate: '2027-04-20' })
      .expect(400);
    await api(app, cookie)
      .patch(`/terms/${terms[2]!.id}`)
      .send({ startDate: '2027-04-20', endDate: '2027-07-20' })
      .expect(200);
    // Shrinking the session would push a term outside it.
    await api(app, cookie)
      .patch(`/sessions/${sessionId}`)
      .send({ endDate: '2027-06-30' })
      .expect(400);
    await api(app, cookie)
      .patch(`/sessions/${sessionId}`)
      .send({ endDate: '2027-08-15' })
      .expect(200);
  });

  it('activates a term: one active term, session CURRENT, previous session CLOSED, audited', async () => {
    const { terms, sessionId } = await sessionWithDatedTerms();
    const empty = await api(app, cookie).get('/academic-context').expect(200);
    expect(empty.body).toEqual({ activeSession: null, activeTerm: null });

    const missing = await api(app, cookie).post(`/terms/${terms[2]!.id}/activate`).expect(400);
    expect(missing.body.error.code).toBe('TERM_DATES_MISSING');

    const first = await api(app, cookie).post(`/terms/${terms[0]!.id}/activate`).expect(200);
    expect(first.body).toMatchObject({
      activeSession: { id: sessionId, status: 'CURRENT' },
      activeTerm: { id: terms[0]!.id, isActive: true },
    });
    await api(app, cookie).post(`/terms/${terms[1]!.id}/activate`).expect(200);
    expect(await prisma.term.count({ where: { isActive: true } })).toBe(1);

    // A new session's term moves the school on and closes the old session.
    const next = await createSession({
      name: '2027/2028',
      startDate: '2027-09-01',
      endDate: '2028-07-31',
    }).expect(201);
    const nextFirst = (next.body.terms as TermBody[])[0]!;
    await api(app, cookie)
      .patch(`/terms/${nextFirst.id}`)
      .send({ startDate: '2027-09-06', endDate: '2027-12-10' })
      .expect(200);
    await api(app, cookie).post(`/terms/${nextFirst.id}/activate`).expect(200);
    const sessions = await prisma.academicSession.findMany({ orderBy: { startDate: 'asc' } });
    expect(sessions.map((s) => s.status)).toEqual(['CLOSED', 'CURRENT']);

    const audit = await prisma.auditLog.findMany({ where: { action: 'term.activated' } });
    expect(audit).toHaveLength(3);

    // The active term must keep its dates.
    await api(app, cookie)
      .patch(`/terms/${nextFirst.id}`)
      .send({ startDate: null, endDate: null })
      .expect(400);
  });

  it('keeps exactly one active term when two activations race', async () => {
    const { terms } = await sessionWithDatedTerms();
    const results = await Promise.all([
      api(app, cookie).post(`/terms/${terms[0]!.id}/activate`),
      api(app, cookie).post(`/terms/${terms[1]!.id}/activate`),
    ]);
    const statuses = results.map((r) => r.status).sort();
    // Either one wins and the other gets 409, or they ran one after the other.
    expect([
      [200, 409],
      [200, 200],
    ]).toContainEqual(statuses);
    expect(await prisma.term.count({ where: { isActive: true } })).toBe(1);
    expect(await prisma.academicSession.count({ where: { status: 'CURRENT' } })).toBe(1);
  });

  it('serves the academic context to every role', async () => {
    const { terms } = await sessionWithDatedTerms();
    await api(app, cookie).post(`/terms/${terms[0]!.id}/activate`).expect(200);
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    const teacherCookie = await login(app, teacher.loginId, teacher.password);
    const res = await api(app, teacherCookie).get('/academic-context').expect(200);
    expect(res.body).toMatchObject({
      activeSession: { name: '2026/2027' },
      activeTerm: { name: 'First Term', startDate: '2026-09-07', nextTermBegins: '2027-01-04' },
    });
    await api(app, teacherCookie).get('/sessions').expect(403);
  });
});
