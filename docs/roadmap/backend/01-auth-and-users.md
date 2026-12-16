# BE-1: Auth, roles and user management

- **Goal:** all four roles can log in, change their first password, and be managed by Admins (students, teachers) and the Super Admin (Admins). Access control is enforced and tested.
- **Target:** 3–5 Dec 2026. Part of **M1 (8 Dec)**.
- **Depends on:** BE-0.
- **Read first:** ADR-0005, ADR-0006, ADR-0007, ADR-0009, ADR-0018, `docs/security/security-and-data-protection.md`.
- **Open questions:** Q1 (login identifier), Q24 (gender not collected).
- **Pairs with:** FE-1.

---

## BE-1.1 Sessions, login and password change

**Data model:** `User` complete (see data model). Seed: one Super Admin.

**Endpoints**

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/auth/login` | Public | `{ loginId, password }` → sets cookie, returns `{ user: { id, role, displayName, mustChangePassword } }` |
| POST | `/auth/logout` | Any logged in | Deletes session, clears cookie |
| GET | `/auth/me` | Any logged in | Current user + role-specific profile summary (student: name, class, admission no.; teacher: name) |
| POST | `/auth/change-password` | Any logged in | `{ currentPassword, newPassword, confirmPassword }` |

**Rules**
- Session store as ADR-0005 (`SessionService`: `create`, `get`, `touch`, `destroy`, `destroyAllForUser`).
- Guards registered globally in order: `CsrfGuard`, `AuthGuard`, `PasswordChangeGuard`, `RolesGuard`.
- Lockout and rate limiting as ADR-0005 (`LoginThrottleService` with Redis counters); the per-IP limit counts failed logins only (ADR-0019). Revoked users get the same generic error.
- Change password: verify current, apply password rules from `packages/shared/src/password.ts` (min 8, max 72, not equal to loginId, not in common list, not equal to current), set `mustChangePassword=false`, `passwordChangedAt`, destroy all sessions, issue a new one. Audit `user.password.changed`.
- `lastLoginAt` updated; audit `auth.login.success`.

**Tests**
- e2e: login success sets an HttpOnly cookie; wrong password → 401 generic; unknown user → 401 with similar timing (assert verify was called on dummy hash); 6th failure → 423; IP limit (30 failures) → 429 and successful logins never count; revoked → 401.
- e2e: user with `mustChangePassword` gets 403 `PASSWORD_CHANGE_REQUIRED` on any other route; after change, access works and the old session cookie no longer works.
- e2e: POST without `X-Requested-With` → 403; wrong Origin → 403.
- Unit: password rules; session TTLs per role.

**Done when:** the four roles (seeded) can log in, are forced to change password, and logout invalidates the cookie.

## BE-1.2 Audit service and PolicyService base

**Do**
- `AuditService.record(tx, entry)` + `GET /audit-logs` (filters: `actorUserId`, `action`, `entityType`, `entityId`, `from`, `to`; paginated).
- `PolicyService` skeleton with `isAdmin(user)` and the method signatures from ADR-0007 (bodies completed in BE-2 and BE-4).
- Route-scan test now enforced on all routes.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/audit-logs` | ADMIN, SUPER_ADMIN | Paginated audit list |

**Tests:** audit row is written in the same transaction (force an error after the write; assert no row); route-scan test fails when a test route without decorators is added.

## BE-1.3 Admin accounts (Super Admin)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/admins` | SUPER_ADMIN | List admins |
| POST | `/admins` | SUPER_ADMIN | `{ username, displayName }` → returns `{ admin, temporaryPassword }` (only time it is shown) |
| PATCH | `/admins/:id` | SUPER_ADMIN | Update displayName |
| POST | `/admins/:id/reset-password` | SUPER_ADMIN | New 6-char password, forces change, destroys sessions |
| POST | `/admins/:id/revoke` | SUPER_ADMIN | Status REVOKED, destroy sessions |
| POST | `/admins/:id/restore` | SUPER_ADMIN | Status ACTIVE and a new password in the same step → `{ admin, temporaryPassword }` |

**Rules:** max active Admins = setting `limits.maxAdmins` (default 3) → 409 `ADMIN_LIMIT_REACHED`. Super Admin cannot revoke themself. Username: 3–30 chars, letters, digits, dot, underscore; stored uppercased as loginId. Audits: `admin.created`, `admin.updated`, `user.password.reset`, `admin.revoked`, `user.restored`. `limits.maxAdmins` is read from the constant default in `packages/shared/src/settings.ts` until the `SchoolSetting` table lands in BE-4.1.

**Tests:** non-super-admin → 403/404; limit; temporary password returned once and login works with it; revoke kills an active session immediately.

## BE-1.4 Students

**Data model:** `Student`. `Enrollment` is created in BE-2; until then `POST /students` stores the student and the class assignment is added once BE-2 lands (keep `classId` in the create schema behind a TODO and wire it in BE-2.4).

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/students` | ADMIN, SUPER_ADMIN | Search and list. `q` matches first/middle/last name (case-insensitive, partial), Student ID, Admission Number (exact or prefix). Filters: `classId`, `sessionId`, `status`, `departmentId` |
| POST | `/students` | ADMIN, SUPER_ADMIN | Create student + user → `{ student, temporaryPassword }` |
| GET | `/students/:id` | ADMIN, SUPER_ADMIN | Full profile incl. current enrollment |
| PATCH | `/students/:id` | ADMIN, SUPER_ADMIN | Edit profile fields; Admission Number change updates loginId (audited) |
| POST | `/students/:id/reset-password` | ADMIN, SUPER_ADMIN | New password (shown once), forces change |
| POST | `/students/:id/clear-lockout` | ADMIN, SUPER_ADMIN | Clears login lockout |
| POST | `/students/:id/deactivate` | ADMIN, SUPER_ADMIN | Status WITHDRAWN + user REVOKED (data kept) |
| POST | `/students/:id/reactivate` | ADMIN, SUPER_ADMIN | Reverse, with a new generated password in the same step → `{ student, temporaryPassword }` |
| PUT | `/students/:id/photo` | ADMIN, SUPER_ADMIN | Multipart upload (ADR-0018) |
| DELETE | `/students/:id` | SUPER_ADMIN | Permanently delete a record added by mistake; 409 if it has any results, comments, report cards, parent links, SMS, promotion decision or sign-in (ADR-0024) |
| DELETE | `/students/:id/photo` | ADMIN, SUPER_ADMIN | Remove photo |
| GET | `/students/:id/photo` | ADMIN, SUPER_ADMIN, own STUDENT | Stream photo |
| GET | `/me/student` | STUDENT | Own profile (no other students' data) |

**Rules**
- Required fields per brief §5.3: first name, last name, Student ID, Admission Number, date of birth (age computed; reject future dates and ages outside 1–25), parent phone (normalised, must be a Nigerian mobile), class (from BE-2), home address, state of origin (one of the 36 states + FCT, list in shared), residency (DAY default).
- Unique Student ID and Admission Number → 409 with the field name. An Admission Number that parses as a Nigerian mobile number is rejected (400), because it would be read as a phone login (ADR-0006).
- Until BE-2.4: `classId` is accepted in the create schema but not stored; list filters `classId`, `sessionId`, `departmentId` are added with BE-2.4; `currentEnrollment` and the `/auth/me` class are `null`.
- Search uses `pg_trgm` index on `lower(first||' '||middle||' '||last)`; enable the extension in the migration.
- Students cannot change their profile (brief: Admin edits). `GET /me/student` hides nothing of their own but returns no internal IDs of other entities beyond what the UI needs.

**Tests:** create → login with temp password → forced change; duplicate Student ID → 409; phone `0803…` stored as `+234…`; search by partial name, Student ID, Admission Number; student cannot GET another student's photo (404); photo upload rejects a renamed `.exe` (magic bytes); 3 MB limit.

## BE-1.5 Teachers

**Data model:** `Teacher`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/teachers` | ADMIN, SUPER_ADMIN | List and search (name, Teacher ID, phone), filter `status` |
| POST | `/teachers` | ADMIN, SUPER_ADMIN | `{ teacherNumber, firstName, lastName, phone }` → `{ teacher, temporaryPassword }` |
| GET | `/teachers/:id` | ADMIN, SUPER_ADMIN | Profile + current assignments and class-teacher role (filled from BE-2) |
| PATCH | `/teachers/:id` | ADMIN, SUPER_ADMIN | Edit; Teacher ID change updates loginId (audited); phone change does not |
| POST | `/teachers/:id/reset-password` | ADMIN, SUPER_ADMIN | |
| POST | `/teachers/:id/clear-lockout` | ADMIN, SUPER_ADMIN | |
| POST | `/teachers/:id/revoke` | ADMIN, SUPER_ADMIN | Status LEFT, user REVOKED, sessions destroyed, active assignments ended (BE-2 wires the assignment part) |
| POST | `/teachers/:id/restore` | ADMIN, SUPER_ADMIN | Status ACTIVE and a new generated password in the same step; the current session's assignments and class-teacher roles the revoke ended come back where still free (Haneef, 16 Dec 2026) → `{ teacher, temporaryPassword, notRestored }` |
| GET | `/me/teacher` | TEACHER | Own profile |

**Rules:** teachers log in with their Teacher ID (ADR-0006, Q1 answered): 2–20 characters, letters, digits, `-`, `/`, stored uppercased in `User.loginId`, must not parse as a Nigerian mobile number, unique across all login IDs (409). Phone unique among teachers; first and last name only (no middle name, brief §5.4).

**Tests:** revoke while teacher logged in → next request 401; history (audit rows authored by the teacher) still readable.

---

## Phase exit criteria

- Super Admin creates an Admin; Admin creates a student and a teacher; each logs in with the one-time password, is forced to change it, and lands on `/auth/me` with the right role.
- Access-matrix suite covers every BE-1 endpoint for all roles and passes.
- Revoking a teacher logs them out instantly.
