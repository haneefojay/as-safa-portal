import { describe, expect, it } from 'vitest';
import { passwordChecklist } from './password-checklist';

const met = (password: string, currentPassword?: string) =>
  Object.fromEntries(
    passwordChecklist(password, {
      loginId: 'ASA/2026/001',
      ...(currentPassword === undefined ? {} : { currentPassword }),
    }).map((item) => [item.id, item.met]),
  );

describe('passwordChecklist', () => {
  it('ticks nothing while the field is empty', () => {
    expect(met('')).toEqual({ length: false, common: false, 'login-id': false, current: false });
  });

  it('flags a short password but ticks the rules it already meets', () => {
    expect(met('Kola7')).toEqual({ length: false, common: true, 'login-id': true, current: true });
  });

  it('flags a common password whatever its case', () => {
    expect(met('PASSWORD1').common).toBe(false);
  });

  it('flags the Login ID, compared the way logins are (trimmed, uppercased)', () => {
    expect(met('asa/2026/001')['login-id']).toBe(false);
  });

  it('flags a new password equal to the current one', () => {
    expect(met('Abuja-Sunrise-42', 'Abuja-Sunrise-42').current).toBe(false);
    expect(met('Abuja-Sunrise-42', 'k7Pm2x').current).toBe(true);
  });

  it('ticks every rule for a good password', () => {
    expect(Object.values(met('Abuja-Sunrise-42', 'k7Pm2x')).every(Boolean)).toBe(true);
  });

  it('flags a password over 72 characters', () => {
    expect(met('a1'.repeat(37)).length).toBe(false);
  });
});
