import { describe, expect, it } from 'vitest';
import { ApiError } from './api-client';
import { authRedirectFor, loginUrl, safeNextPath } from './auth-redirect';

const error = (status: number, code: string) => new ApiError({ status, code, message: '' });

describe('authRedirectFor', () => {
  it('sends a 401 to login and remembers the page', () => {
    expect(authRedirectFor(error(401, 'UNAUTHENTICATED'), '/admin/students?page=2')).toBe(
      '/login?next=%2Fadmin%2Fstudents%3Fpage%3D2',
    );
  });

  it('sends PASSWORD_CHANGE_REQUIRED to the change-password form', () => {
    expect(authRedirectFor(error(403, 'PASSWORD_CHANGE_REQUIRED'), '/student')).toBe(
      '/change-password',
    );
    expect(authRedirectFor(error(403, 'PASSWORD_CHANGE_REQUIRED'), '/change-password')).toBeNull();
  });

  it('leaves other errors to be shown in place', () => {
    expect(authRedirectFor(error(403, 'FORBIDDEN'), '/admin')).toBeNull();
    expect(authRedirectFor(error(404, 'NOT_FOUND'), '/teacher/scores/x/y')).toBeNull();
    expect(authRedirectFor(new Error('boom'), '/admin')).toBeNull();
  });
});

describe('safeNextPath', () => {
  it('accepts same-origin portal paths', () => {
    expect(safeNextPath('/teacher/scores/c1/s1')).toBe('/teacher/scores/c1/s1');
    expect(safeNextPath('/admin/students?page=2')).toBe('/admin/students?page=2');
  });

  it.each([
    'https://evil.example/admin',
    '//evil.example/admin',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login',
    '/r/abc',
    '/administrator',
    '',
    null,
  ])('rejects %s', (next) => {
    expect(safeNextPath(next)).toBeNull();
  });

  it('drops an unsafe next from the login URL', () => {
    expect(loginUrl('https://evil.example')).toBe('/login');
  });
});
