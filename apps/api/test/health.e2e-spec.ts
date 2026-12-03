import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { WORKER_HEARTBEAT_KEY } from '../src/infra/queue/queue-names';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';

describe('GET /api/v1/health', () => {
  let app: NestExpressApplication;
  let redis: RedisService;

  beforeAll(async () => {
    ({ app, redis } = await createTestApp());
  });

  afterEach(async () => {
    await redis.client.del(WORKER_HEARTBEAT_KEY);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is public and reports db and redis ok', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({ db: 'ok', redis: 'ok', version: expect.any(String) });
    expect(res.headers['x-request-id']).toMatch(/^req_/);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('is degraded while the worker heartbeat is missing', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'degraded', worker: 'down' });
  });

  it('is ok when the worker heartbeat is present', async () => {
    await redis.client.set(WORKER_HEARTBEAT_KEY, '{}', 'EX', 60);
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toEqual({
      status: 'ok',
      db: 'ok',
      redis: 'ok',
      worker: 'ok',
      version: expect.any(String),
    });
  });

  it('keeps an incoming request ID from Nginx', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Request-Id', 'nginx-abc123def')
      .expect(200);
    expect(res.headers['x-request-id']).toBe('nginx-abc123def');
  });

  it('returns the ADR-0004 error shape for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: expect.any(String),
        requestId: expect.stringMatching(/^req_/),
      },
    });
  });
});
