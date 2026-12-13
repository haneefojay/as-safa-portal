import { createServer, type IncomingMessage, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { REVALIDATE_SECRET_HEADER } from '@asafa/shared';
import { type EnvService } from '../../config/env.service';
import { newsPaths, RevalidateClient } from './revalidate.client';

const SECRET = 'revalidate-secret-for-the-unit-test-000';

function envFor(url: string): EnvService {
  const values: Record<string, string> = { WEB_INTERNAL_URL: url, REVALIDATE_SECRET: SECRET };
  return { get: (key: string) => values[key] } as unknown as EnvService;
}

describe('RevalidateClient', () => {
  let server: Server;
  let url: string;
  let status = 200;
  const received: { path?: string; secret?: string; body?: unknown }[] = [];

  beforeAll(async () => {
    server = createServer((req: IncomingMessage, res) => {
      let data = '';
      req.on('data', (chunk: Buffer) => (data += chunk.toString()));
      req.on('end', () => {
        received.push({
          path: req.url,
          secret: req.headers[REVALIDATE_SECRET_HEADER] as string,
          body: JSON.parse(data) as unknown,
        });
        res.statusCode = status;
        res.end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    received.length = 0;
    status = 200;
  });

  it('posts the changed paths with the shared secret', async () => {
    const client = new RevalidateClient(envFor(url));
    await expect(client.revalidate(newsPaths('sports-day'))).resolves.toBe(true);
    expect(received).toEqual([
      {
        path: '/api/revalidate',
        secret: SECRET,
        body: { paths: ['/', '/news', '/news/sports-day', '/sitemap.xml'] },
      },
    ]);
  });

  it('returns false, without throwing, when the web app refuses or is down', async () => {
    status = 401;
    await expect(new RevalidateClient(envFor(url)).revalidate(['/'])).resolves.toBe(false);
    const down = new RevalidateClient(envFor('http://127.0.0.1:9'));
    await expect(down.revalidate(['/'])).resolves.toBe(false);
  });
});
