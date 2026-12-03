import { hasPermission, Permission } from './permissions.js';
import { Role } from './roles.js';

describe('permissions', () => {
  it('admins cannot enter scores; teachers cannot publish (brief §4)', () => {
    expect(hasPermission(Role.ADMIN, Permission.SCORES_EDIT)).toBe(false);
    expect(hasPermission(Role.SUPER_ADMIN, Permission.SCORES_EDIT)).toBe(false);
    expect(hasPermission(Role.TEACHER, Permission.RESULTS_PUBLISH)).toBe(false);
  });

  it('Super Admin has every Admin permission plus admins.manage', () => {
    for (const permission of Object.values(Permission)) {
      if (hasPermission(Role.ADMIN, permission)) {
        expect(hasPermission(Role.SUPER_ADMIN, permission)).toBe(true);
      }
    }
    expect(hasPermission(Role.SUPER_ADMIN, Permission.ADMINS_MANAGE)).toBe(true);
    expect(hasPermission(Role.ADMIN, Permission.ADMINS_MANAGE)).toBe(false);
  });

  it('Q11 defaults: teachers cannot see the broadsheet or send announcements', () => {
    expect(hasPermission(Role.TEACHER, Permission.BROADSHEET_VIEW)).toBe(false);
    expect(hasPermission(Role.TEACHER, Permission.ANNOUNCEMENTS_SEND)).toBe(false);
  });
});
