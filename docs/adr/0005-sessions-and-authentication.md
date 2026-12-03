# ADR-0005: Server-side sessions and authentication

- **Status:** Accepted (per-IP limit amended by [ADR-0019](0019-login-ip-limit-counts-failures.md))
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §5.1, §7, §8

## Context

There are no email flows. Admins generate 6-character passwords, which are weak. Admins must be able to cut off a teacher instantly. Users are often on shared or borrowed phones.

## Decision

**Passwords**
- Hashing: `argon2id` (library `argon2`), parameters memoryCost 19 MiB, timeCost 2, parallelism 1 (OWASP minimum; keeps login fast on a small VPS).
- Generated passwords: 6 characters from an alphabet with no look-alikes: `ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789`, using `crypto.randomInt`. Must contain at least one letter and one digit. Shown once in the API response, never stored or logged in plain text.
- User-chosen passwords: at least 8 characters, at most 72, must not equal the login identifier, must not be the generated password. Checked against a small list of common passwords (top 1,000, bundled in `packages/shared`).

**Sessions**
- Opaque session ID: 32 random bytes, base64url, in cookie `asafa_sid`: `HttpOnly`, `Secure` (production), `SameSite=Lax`, `Path=/`.
- Redis stores `sess:<sha256(sid)>` → `{ userId, role, mustChangePassword, createdAt, lastSeenAt, ip, userAgent }`. We store the hash of the ID so a Redis dump does not leak live sessions.
- A set `user-sessions:<userId>` lists that user's session hashes, so revoking a user deletes all sessions at once.
- Idle timeout 2 hours for staff, 30 minutes for students (shared phones). Absolute lifetime 12 hours. Sliding refresh on activity at most once per minute.
- On password change or reset: delete all sessions of that user; the current session is re-issued after a successful change.
- On logout: delete the session and clear the cookie.

**Forced password change**
- `mustChangePassword` is true after creation and after every reset. While true, only `GET /auth/me`, `POST /auth/change-password` and `POST /auth/logout` are allowed. Every other endpoint returns 403 `PASSWORD_CHANGE_REQUIRED`. Implemented as a global guard, not per controller.

**Rate limiting and lockout** (Redis counters)
- Per login identifier: 5 failed attempts in 15 minutes locks the identifier for 15 minutes (423 `ACCOUNT_TEMPORARILY_LOCKED`).
- Per IP: 30 login attempts per 15 minutes (429). Schools often share one IP; this limit is deliberately generous.
- Error message on failure is always "Incorrect login details." Do not reveal whether the identifier exists. Run argon2 verify against a dummy hash when the user is not found, so timing is similar.
- Admin can clear a lockout from the user's profile (audited).

**CSRF**
- `SameSite=Lax` cookies plus a required header `X-Requested-With: asafa-web` on every non-GET request, plus an `Origin` check against `APP_ORIGIN`. No CSRF token needed.

**Revocation**
- Revoking a teacher or Admin sets `User.status = REVOKED`, deletes all their sessions and blocks login. History stays.

## Consequences

- Good: instant cut-off; no JWT refresh logic; cookies work for the server-rendered Next.js pages.
- Bad: Redis is required for login. Redis persistence (AOF) is mandatory, otherwise a restart logs everybody out (acceptable but annoying).
- Follow-up: `packages/shared` exports the password rules so the change-password form validates the same way.

## Alternatives considered

- **JWT:** cannot be revoked instantly without a deny list, which is a session store anyway.
- **express-session + connect-redis:** works, but our own small service gives the per-user session index and hashed IDs we need.
