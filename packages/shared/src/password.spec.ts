import {
  basicPasswordProblems,
  GENERATED_PASSWORD_ALPHABET,
  isWellFormedGeneratedPassword,
  newPasswordProblems,
  PasswordProblem,
} from './password.js';

describe('password rules', () => {
  it('accepts a reasonable password', () => {
    expect(newPasswordProblems('Bello-Aisha-2026', { loginId: 'ASA/2020/001' })).toEqual([]);
  });

  it('enforces 8 to 72 characters', () => {
    expect(basicPasswordProblems('Ab3$xyz')).toContain(PasswordProblem.TOO_SHORT);
    expect(basicPasswordProblems('a'.repeat(73))).toContain(PasswordProblem.TOO_LONG);
    expect(basicPasswordProblems('Zq7#pLm2')).toEqual([]);
  });

  it('rejects common passwords, ignoring case', () => {
    expect(basicPasswordProblems('password')).toContain(PasswordProblem.TOO_COMMON);
    expect(basicPasswordProblems('PassWord')).toContain(PasswordProblem.TOO_COMMON);
    expect(basicPasswordProblems('12345678')).toContain(PasswordProblem.TOO_COMMON);
  });

  it('rejects the login ID in any case', () => {
    expect(newPasswordProblems('asa/2020/001', { loginId: 'ASA/2020/001' })).toContain(
      PasswordProblem.SAME_AS_LOGIN_ID,
    );
    expect(newPasswordProblems('t0014asafa', { loginId: 'T0014ASAFA' })).toContain(
      PasswordProblem.SAME_AS_LOGIN_ID,
    );
  });

  it('rejects the current password', () => {
    expect(
      newPasswordProblems('Kaduna-Road-9', {
        loginId: 'ASA/1',
        currentPassword: 'Kaduna-Road-9',
      }),
    ).toEqual([PasswordProblem.SAME_AS_CURRENT]);
  });
});

describe('generated passwords', () => {
  it('alphabet has no look-alike characters', () => {
    for (const char of '01OIlo') expect(GENERATED_PASSWORD_ALPHABET).not.toContain(char);
  });

  it('checks shape', () => {
    expect(isWellFormedGeneratedPassword('Ab3dEf')).toBe(true);
    expect(isWellFormedGeneratedPassword('abcdef')).toBe(false);
    expect(isWellFormedGeneratedPassword('234567')).toBe(false);
    expect(isWellFormedGeneratedPassword('Ab3dE')).toBe(false);
    expect(isWellFormedGeneratedPassword('Ab3dE0')).toBe(false);
  });
});
