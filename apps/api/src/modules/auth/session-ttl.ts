import { Role } from '@asafa/shared';

/** ADR-0005 session lifetimes, in seconds. */
export const STAFF_IDLE_SECONDS = 2 * 60 * 60;
export const STUDENT_IDLE_SECONDS = 30 * 60; // shared phones
export const ABSOLUTE_LIFETIME_SECONDS = 12 * 60 * 60;
/** Sliding refresh at most once a minute. */
export const TOUCH_INTERVAL_MS = 60 * 1000;

export function idleSeconds(role: Role): number {
  return role === Role.STUDENT ? STUDENT_IDLE_SECONDS : STAFF_IDLE_SECONDS;
}

/** Redis TTL for a session seen at `nowMs`: the idle timeout, capped by the absolute lifetime. */
export function sessionTtlSeconds(role: Role, createdAtMs: number, nowMs: number): number {
  const remainingAbsolute = Math.floor(
    (createdAtMs + ABSOLUTE_LIFETIME_SECONDS * 1000 - nowMs) / 1000,
  );
  return Math.min(idleSeconds(role), remainingAbsolute);
}

export function shouldTouch(lastSeenAtMs: number, nowMs: number): boolean {
  return nowMs - lastSeenAtMs >= TOUCH_INTERVAL_MS;
}
