import { Role } from '@asafa/shared';
import {
  ABSOLUTE_LIFETIME_SECONDS,
  idleSeconds,
  sessionTtlSeconds,
  shouldTouch,
} from './session-ttl';

describe('session TTLs (ADR-0005)', () => {
  it('students idle out after 30 minutes, staff after 2 hours', () => {
    expect(idleSeconds(Role.STUDENT)).toBe(30 * 60);
    for (const role of [Role.TEACHER, Role.ADMIN, Role.SUPER_ADMIN]) {
      expect(idleSeconds(role)).toBe(2 * 60 * 60);
    }
  });

  it('uses the idle timeout early in the session', () => {
    const created = Date.UTC(2026, 11, 3, 8);
    expect(sessionTtlSeconds(Role.TEACHER, created, created)).toBe(2 * 60 * 60);
    expect(sessionTtlSeconds(Role.STUDENT, created, created + 60_000)).toBe(30 * 60);
  });

  it('never extends past the 12-hour absolute lifetime', () => {
    const created = Date.UTC(2026, 11, 3, 8);
    const elevenAndAHalfHours = (ABSOLUTE_LIFETIME_SECONDS - 30 * 60) * 1000;
    expect(sessionTtlSeconds(Role.ADMIN, created, created + elevenAndAHalfHours)).toBe(30 * 60);
    expect(
      sessionTtlSeconds(Role.ADMIN, created, created + ABSOLUTE_LIFETIME_SECONDS * 1000),
    ).toBeLessThanOrEqual(0);
  });

  it('touches at most once a minute', () => {
    expect(shouldTouch(0, 59_999)).toBe(false);
    expect(shouldTouch(0, 60_000)).toBe(true);
  });
});
