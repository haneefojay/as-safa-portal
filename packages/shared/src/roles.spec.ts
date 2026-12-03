import { ADMIN_ROLES, ROLES, Role, isRole } from './roles.js';

describe('roles', () => {
  it('has the four roles from the brief', () => {
    expect(ROLES).toEqual(['SUPER_ADMIN', 'ADMIN', 'TEACHER', 'STUDENT']);
    expect(ADMIN_ROLES).toEqual([Role.SUPER_ADMIN, Role.ADMIN]);
  });

  it('recognises role strings', () => {
    expect(isRole('TEACHER')).toBe(true);
    expect(isRole('teacher')).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});
