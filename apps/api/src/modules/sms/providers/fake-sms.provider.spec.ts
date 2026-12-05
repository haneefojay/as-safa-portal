import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeSmsProvider } from './fake-sms.provider';

describe('FakeSmsProvider', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'fake-sms-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('keeps sent messages in memory and writes no file by default', async () => {
    const provider = new FakeSmsProvider();
    await provider.send('+2348031234567', 'Hello', 'ref-1');
    expect(provider.inbox).toEqual([
      expect.objectContaining({ to: '+2348031234567', ref: 'ref-1' }),
    ]);
  });

  it('appends each sent message to the outbox file as one JSON line', async () => {
    const file = join(dir, 'outbox.jsonl');
    const provider = new FakeSmsProvider(file);
    await provider.send('+2348031234567', 'First', 'ref-1');
    await provider.send('+2348039876543', 'Second', 'ref-2');
    const lines = (await readFile(file, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as unknown);
    expect(lines).toEqual([
      expect.objectContaining({ to: '+2348031234567', message: 'First', ref: 'ref-1' }),
      expect.objectContaining({ to: '+2348039876543', message: 'Second', ref: 'ref-2' }),
    ]);
  });

  it('writes nothing for a send that fails', async () => {
    const file = join(dir, 'outbox.jsonl');
    const provider = new FakeSmsProvider(file);
    provider.failNext(1, true);
    await expect(provider.send('+2348031234567', 'Hello', 'ref-1')).rejects.toThrow(
      'Number rejected',
    );
    await expect(readFile(file, 'utf8')).rejects.toThrow();
  });
});
