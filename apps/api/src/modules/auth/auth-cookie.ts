import { type CookieOptions, type Response } from 'express';
import { SESSION_COOKIE } from './session.service';

/** ADR-0005: HttpOnly, Secure in production, SameSite=Lax, Path=/. A browser-session cookie. */
export function sessionCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'lax', path: '/' };
}

export function setSessionCookie(res: Response, sid: string, secure: boolean): void {
  res.cookie(SESSION_COOKIE, sid, sessionCookieOptions(secure));
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions(secure));
}

export function readSessionCookie(cookies: unknown): string | undefined {
  if (typeof cookies !== 'object' || cookies === null) return undefined;
  const value = (cookies as Record<string, unknown>)[SESSION_COOKIE];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
