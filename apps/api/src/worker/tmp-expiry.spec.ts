import { mkdtemp, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type EnvService } from '../config/env.service';
import { FileStorage } from '../infra/file-storage/file-storage.service';
import { expireTmpFiles, TMP_FILE_TTL_MS } from './tmp-expiry';

describe('expireTmpFiles', () => {
  let root: string;
  let storage: FileStorage;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'asafa-storage-'));
    storage = new FileStorage({ get: () => root } as unknown as EnvService);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('deletes generated PDFs older than 24 hours and keeps newer ones and other folders', async () => {
    const now = new Date('2026-12-12T12:00:00Z');
    const old = new Date(now.getTime() - TMP_FILE_TTL_MS - 60_000);
    const fresh = new Date(now.getTime() - 60_000);
    await storage.put('tmp/pdf/old-class.pdf', Buffer.from('a'));
    await storage.put('tmp/pdf/fresh-card.pdf', Buffer.from('b'));
    await storage.put('public/branding/logo.png', Buffer.from('c'));
    await utimes(join(root, 'tmp/pdf/old-class.pdf'), old, old);
    await utimes(join(root, 'tmp/pdf/fresh-card.pdf'), fresh, fresh);
    await utimes(join(root, 'public/branding/logo.png'), old, old);

    expect(await expireTmpFiles(storage, now)).toBe(1);
    expect(await storage.exists('tmp/pdf/old-class.pdf')).toBe(false);
    expect(await storage.exists('tmp/pdf/fresh-card.pdf')).toBe(true);
    expect(await storage.exists('public/branding/logo.png')).toBe(true);
  });

  it('does nothing when the folder does not exist yet', async () => {
    expect(await expireTmpFiles(storage)).toBe(0);
  });

  it('refuses a folder outside the storage layout', async () => {
    await expect(storage.list('../etc')).rejects.toThrow('Invalid storage folder');
  });
});
