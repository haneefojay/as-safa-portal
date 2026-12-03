import { normaliseLoginId } from './login-id.js';

describe('normaliseLoginId', () => {
  it('turns any Nigerian mobile format into E.164 (teachers)', () => {
    expect(normaliseLoginId('0803 123 4567')).toBe('+2348031234567');
    expect(normaliseLoginId('8031234567')).toBe('+2348031234567');
    expect(normaliseLoginId('+2348031234567')).toBe('+2348031234567');
  });

  it('uppercases admission numbers (students)', () => {
    expect(normaliseLoginId('asa/2020/001')).toBe('ASA/2020/001');
    expect(normaliseLoginId('  Asa/2020/001 ')).toBe('ASA/2020/001');
  });

  it('uppercases usernames (Admins)', () => {
    expect(normaliseLoginId('superadmin')).toBe('SUPERADMIN');
    expect(normaliseLoginId('SuperAdmin')).toBe(normaliseLoginId('superADMIN'));
  });

  it('returns an empty string for blank input', () => {
    expect(normaliseLoginId('')).toBe('');
    expect(normaliseLoginId('   ')).toBe('');
  });

  it('is idempotent', () => {
    for (const input of ['0803 123 4567', 'asa/2020/001', 'admin']) {
      const once = normaliseLoginId(input);
      expect(normaliseLoginId(once)).toBe(once);
    }
  });
});
