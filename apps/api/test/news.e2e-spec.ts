import { type NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import request from 'supertest';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { RevalidateClient } from '../src/modules/news/revalidate.client';
import { createTestApp } from './utils/create-test-app';
import { createUser } from './utils/fixtures';
import { api, binary, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const draft = (title = 'Inter-House Sports 2026') => ({
  title,
  excerpt: 'Blue House won the relay.',
  body: '## Results\n\n- Blue House: 1st\n- Gold House: 2nd\n',
});

describe('news (BE-8.1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let adminCookie: string;
  let superCookie: string;
  let teacherCookie: string;
  let studentCookie: string;
  let revalidate: jest.SpyInstance;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const admin = await createUser(prisma, { role: 'ADMIN', displayName: 'Mrs Bello' });
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    const student = await createUser(prisma, { role: 'STUDENT' });
    adminCookie = await login(app, admin.loginId, admin.password);
    superCookie = await login(app, superAdmin.loginId, superAdmin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    studentCookie = await login(app, student.loginId, student.password);
    revalidate = jest.spyOn(app.get(RevalidateClient), 'revalidate').mockResolvedValue(true);
  });

  afterEach(() => {
    revalidate.mockRestore();
  });

  const create = async (body: object = draft(), cookie = adminCookie) =>
    (await api(app, cookie).post('/news').send(body).expect(201)).body as {
      id: string;
      slug: string;
      status: string;
      publishedAt: string | null;
    };

  const publish = (id: string) => api(app, adminCookie).post(`/news/${id}/publish`).expect(200);
  const anonymous = () => api(app);

  it('creates a draft with a slug from the title, audited, not on the website', async () => {
    const post = await create();
    expect(post).toMatchObject({
      slug: 'inter-house-sports-2026',
      status: 'DRAFT',
      publishedAt: null,
      author: { name: 'Mrs Bello' },
      coverImageUrl: null,
    });

    await anonymous().get('/public/news/inter-house-sports-2026').expect(404);
    const list = await anonymous().get('/public/news').expect(200);
    expect(list.body).toMatchObject({ items: [], total: 0 });
    expect(revalidate).not.toHaveBeenCalled();

    const audit = await prisma.auditLog.findMany({ where: { entityId: post.id } });
    expect(audit.map((row) => row.action)).toEqual(['news.created']);
  });

  it('makes slugs unique with -2, -3 suffixes', async () => {
    const slugs = [];
    for (let i = 0; i < 3; i += 1) slugs.push((await create()).slug);
    expect(slugs).toEqual([
      'inter-house-sports-2026',
      'inter-house-sports-2026-2',
      'inter-house-sports-2026-3',
    ]);
  });

  it('publishes: public list and post, revalidation, audit; publish again changes nothing', async () => {
    const post = await create();
    const published = await publish(post.id);
    expect(published.body).toMatchObject({ status: 'PUBLISHED' });
    expect(published.body.publishedAt).toEqual(expect.any(String));
    expect(revalidate).toHaveBeenCalledWith([
      '/',
      '/news',
      '/news/inter-house-sports-2026',
      '/sitemap.xml',
    ]);

    const one = await anonymous().get('/public/news/inter-house-sports-2026').expect(200);
    expect(one.headers['cache-control']).toBe('public, max-age=60');
    expect(one.body).toEqual({
      slug: 'inter-house-sports-2026',
      title: 'Inter-House Sports 2026',
      excerpt: 'Blue House won the relay.',
      body: draft().body,
      coverImageUrl: null,
      publishedAt: published.body.publishedAt,
      updatedAt: expect.any(String),
    });
    // The public shape names no ids and no author account.
    expect(JSON.stringify(one.body)).not.toMatch(/"id"|author|loginId/);

    revalidate.mockClear();
    const again = await publish(post.id);
    expect(again.body.publishedAt).toBe(published.body.publishedAt);
    expect(revalidate).not.toHaveBeenCalled();
    const audit = await prisma.auditLog.findMany({
      where: { entityId: post.id },
      orderBy: { at: 'asc' },
    });
    expect(audit.map((row) => row.action)).toEqual(['news.created', 'news.published']);
  });

  it('lists published posts newest first, paginated, without drafts', async () => {
    const ids = [];
    for (const title of ['First post', 'Second post', 'Third post', 'Draft only']) {
      ids.push((await create(draft(title))).id);
    }
    for (const [i, id] of ids.slice(0, 3).entries()) {
      await publish(id);
      // Distinct publish times, oldest first.
      await prisma.newsPost.update({
        where: { id },
        data: { publishedAt: new Date(Date.UTC(2026, 11, 1 + i)) },
      });
    }
    const page1 = await anonymous().get('/public/news?pageSize=2').expect(200);
    expect(page1.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(pluck(page1.body.items, 'slug')).toEqual(['third-post', 'second-post']);
    expect(page1.body.items[0]).not.toHaveProperty('body');
    const page2 = await anonymous().get('/public/news?page=2&pageSize=2').expect(200);
    expect(pluck(page2.body.items, 'slug')).toEqual(['first-post']);

    // Admins see drafts too, filterable by status.
    const all = await api(app, adminCookie).get('/news').expect(200);
    expect(all.body.total).toBe(4);
    expect(all.body.items[0]).not.toHaveProperty('body');
    const drafts = await api(app, adminCookie).get('/news?status=DRAFT').expect(200);
    expect(pluck(drafts.body.items, 'title')).toEqual(['Draft only']);
  });

  it('keeps the slug fixed once published; a draft slug follows the title', async () => {
    const post = await create();
    const renamed = await api(app, adminCookie)
      .patch(`/news/${post.id}`)
      .send({ title: 'Sports Day' })
      .expect(200);
    expect(renamed.body.slug).toBe('sports-day');
    expect(revalidate).not.toHaveBeenCalled();

    await publish(post.id);
    revalidate.mockClear();
    const edited = await api(app, adminCookie)
      .patch(`/news/${post.id}`)
      .send({ title: 'Sports Day 2026', excerpt: 'Updated.' })
      .expect(200);
    expect(edited.body).toMatchObject({ slug: 'sports-day', title: 'Sports Day 2026' });
    // An edit to a published post updates the website.
    expect(revalidate).toHaveBeenCalledWith(['/', '/news', '/news/sports-day', '/sitemap.xml']);
    await anonymous()
      .get('/public/news/sports-day')
      .expect(200)
      .expect((res) => expect(res.body.title).toBe('Sports Day 2026'));
  });

  it('unpublishes back to draft (404 publicly) and keeps the first publish date', async () => {
    const post = await create();
    const published = await publish(post.id);
    revalidate.mockClear();
    const unpublished = await api(app, adminCookie).post(`/news/${post.id}/unpublish`).expect(200);
    expect(unpublished.body).toMatchObject({ status: 'DRAFT' });
    expect(unpublished.body.publishedAt).toBe(published.body.publishedAt);
    expect(revalidate).toHaveBeenCalledTimes(1);
    await anonymous().get(`/public/news/${post.slug}`).expect(404);
  });

  it('deletes drafts only: a published post is 409 NEWS_IS_PUBLISHED', async () => {
    const post = await create();
    await publish(post.id);
    const refused = await api(app, adminCookie).delete(`/news/${post.id}`).expect(409);
    expect(refused.body.error.code).toBe('NEWS_IS_PUBLISHED');

    await api(app, adminCookie).post(`/news/${post.id}/unpublish`).expect(200);
    await api(app, superCookie).delete(`/news/${post.id}`).expect(204);
    await api(app, adminCookie).get(`/news/${post.id}`).expect(404);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'news.deleted' } });
    expect(audit).toMatchObject({ entityId: post.id, before: { slug: post.slug } });
  });

  it('a revalidation failure does not fail the publish', async () => {
    // The real client: nothing listens on WEB_INTERNAL_URL in tests, so the call fails.
    revalidate.mockRestore();
    const post = await create();
    await publish(post.id);
    await anonymous().get(`/public/news/${post.slug}`).expect(200);
  });

  it('validates input', async () => {
    const res = await api(app, adminCookie)
      .post('/news')
      .send({ title: ' ', excerpt: 'x'.repeat(301), body: '   ' })
      .expect(400);
    expect(
      pluck<string[]>(res.body.error.details, 'path')
        .map((path) => path[0])
        .sort(),
    ).toEqual(['body', 'excerpt', 'title']);
    await api(app, adminCookie)
      .post('/news')
      .send({ ...draft(), coverImageKey: '../../private/photos/x.webp' })
      .expect(400);
    // A well-formed key that was never uploaded.
    await api(app, adminCookie)
      .post('/news')
      .send({ ...draft(), coverImageKey: 'public/news/00000000-0000-4000-8000-000000000000.webp' })
      .expect(400);
    await anonymous().get('/public/news/Not_A_Slug').expect(404);
  });

  describe('images', () => {
    const upload = (data: Buffer, filename = 'photo.png', cookie = adminCookie) =>
      api(app, cookie).post('/news/images').attach('image', data, { filename });

    it('re-encodes to WebP at most 1600 px wide and serves it publicly with a long cache', async () => {
      const big = await sharp({
        create: { width: 2400, height: 1200, channels: 3, background: '#2e73b8' },
      })
        .png()
        .toBuffer();
      const res = await upload(big).expect(201);
      const image = res.body as { key: string; url: string };
      expect(image.key).toMatch(/^public\/news\/[0-9a-f-]{36}\.webp$/);
      expect(image.url).toBe(`/api/v1/public/files/${image.key.slice('public/'.length)}`);

      const file = await request(app.getHttpServer())
        .get(image.url)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(file.headers['content-type']).toBe('image/webp');
      expect(file.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      const meta = await sharp(file.body as Buffer).metadata();
      expect(meta).toMatchObject({ format: 'webp', width: 1600, height: 800 });
      expect(meta.exif).toBeUndefined();

      // Used as a cover, it appears on the website.
      const post = await create({ ...draft(), coverImageKey: image.key });
      await publish(post.id);
      const pub = await anonymous().get(`/public/news/${post.slug}`).expect(200);
      expect(pub.body.coverImageUrl).toBe(image.url);
    });

    it('rejects files that are not images by their bytes, and files over 5 MB', async () => {
      const notImage = await upload(Buffer.from('MZ fake executable'), 'photo.png').expect(400);
      expect(notImage.body.error.code).toBe('INVALID_FILE');
      const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const big = Buffer.concat([header, Buffer.alloc(5 * 1024 * 1024)]);
      await upload(big).expect(413);
      // Image magic bytes but not a decodable image.
      await upload(Buffer.concat([header, Buffer.alloc(64)])).expect(400);
    });

    it('serves only well-formed news image names', async () => {
      await anonymous().get('/public/files/news/..%2F..%2Fprivate%2Fx.webp').expect(404);
      await anonymous()
        .get('/public/files/news/00000000-0000-4000-8000-000000000000.webp')
        .expect(404);
    });
  });

  it('only Admins and the Super Admin manage news', async () => {
    const post = await create(draft(), superCookie);
    for (const cookie of [teacherCookie, studentCookie]) {
      await api(app, cookie).get('/news').expect(403);
      await api(app, cookie).post('/news').send(draft()).expect(403);
      await api(app, cookie).patch(`/news/${post.id}`).send({ title: 'x' }).expect(403);
      await api(app, cookie).post(`/news/${post.id}/publish`).expect(403);
      await api(app, cookie).delete(`/news/${post.id}`).expect(403);
    }
    await anonymous().get('/news').expect(401);
  });
});
