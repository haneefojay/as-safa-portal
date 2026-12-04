import { randomBytes } from 'node:crypto';
import { decryptCredentials, encryptCredentials } from './credentials-vault.service';

const key = randomBytes(32);
const credentials = [
  { name: 'Aisha Bello', className: 'JSS1 A', loginId: 'ADM-1', password: 'k7Pm2q' },
];

describe('credentials encryption (AES-256-GCM)', () => {
  it('round-trips and never stores the password in clear', () => {
    const sealed = encryptCredentials(key, 'batch-1', credentials);
    expect(sealed).not.toContain('k7Pm2q');
    expect(Buffer.from(sealed, 'base64').toString('latin1')).not.toContain('k7Pm2q');
    expect(decryptCredentials(key, 'batch-1', sealed)).toEqual(credentials);
  });

  it('uses a fresh IV each time', () => {
    expect(encryptCredentials(key, 'b', credentials)).not.toBe(
      encryptCredentials(key, 'b', credentials),
    );
  });

  it('rejects a changed value, another batch id or another key', () => {
    const sealed = encryptCredentials(key, 'batch-1', credentials);
    const raw = Buffer.from(sealed, 'base64');
    raw[raw.length - 1]! ^= 0x01;
    expect(() => decryptCredentials(key, 'batch-1', raw.toString('base64'))).toThrow();
    expect(() => decryptCredentials(key, 'batch-2', sealed)).toThrow();
    expect(() => decryptCredentials(randomBytes(32), 'batch-1', sealed)).toThrow();
  });
});
