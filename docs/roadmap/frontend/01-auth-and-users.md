# FE-1: Auth, portal shell and user management

- **Goal:** users log in and change their first password; each role lands on its dashboard; Admins manage students and teachers; the Super Admin manages Admins.
- **Target:** 4–6 Dec 2026. Part of **M1**.
- **Backend:** BE-1.
- **Read first:** ADR-0005, ADR-0006, design system (OneTimeSecret, forms, DataTable).

---

## FE-1.1 Login and forced password change

**Routes:** `/login` (public), `/change-password` (logged in), `/logout` (action).

**Build**
- Login: school crest and name (from `GET /public/school`), "Login ID" field (helper text: "Students: Admission Number. Teachers: Teacher ID. Admins: username."), password field with show/hide, "Log in" button. No "forgot password" link (no email flows); instead a short line: "Forgotten your password? Ask the school office to reset it."
- Errors: generic "Incorrect login details." Lockout (423): "Too many attempts. Try again in 15 minutes or ask the school office." Rate limit (429) similar.
- After login: if `mustChangePassword` → `/change-password`; else role home (`/admin`, `/teacher`, `/student`). Respect `next` param only for same-origin portal paths.
- Change password: current (pre-filled hint "the password the school gave you"), new, confirm; live checklist of rules from `@asafa/shared` password rules; success → toast and role home.

**API:** `POST /auth/login`, `GET /auth/me`, `POST /auth/change-password`, `POST /auth/logout`, `GET /public/school`.

**Tests:** Playwright flow 1 (Admin creates student → student logs in with temp password → forced change → dashboard) lands here once FE-1.3 exists. Vitest: password checklist.

**Done when:** works on a 360 px phone with the on-screen keyboard open (fields not hidden behind it).

## FE-1.2 Dashboards (skeletons for later phases)

**Routes:** `/admin` (ADMIN, SUPER_ADMIN), `/teacher` (TEACHER), `/student` (STUDENT).

**Build**
- Admin home: current session and term; "Results this term" panel (filled in FE-4 from `results-overview`); quick actions (Add student, Import, Send announcement); new enquiries count (FE-8). Only show numbers people act on.
- Teacher home: "My classes and subjects" list from `/me/assignments` (completion added in FE-4), "My class" card if class teacher.
- Student home: profile summary and "My results" list (FE-5).

**Done when:** each role sees only its own navigation and home.

## FE-1.3 Students

**Routes:** `/admin/students`, `/admin/students/new`, `/admin/students/[id]`.

**Build**
- List: search box (name, Student ID, Admission Number; debounced 300 ms; searches server-side), filters (class, status, department for SS), DataTable (name as `Bello, Aisha`, Admission Number, Student ID, class, parent phone formatted, status). Row → profile.
- Create form: sections Personal (names, DOB with computed age shown), Identifiers (Student ID, Admission Number), Class (class picker; department appears for SS), Contact (parent phone, home address, state of origin select), Residency (Day/Boarding). Inline duplicate errors from 409 mapped to the field.
- After create: `OneTimeSecret` with Login ID + temporary password, buttons "Copy" and "Print slip" (a small printable slip), then "Add another" or "View profile".
- Profile: details with Edit, photo upload (crop to square client-side optional; show upload progress; size/type errors), subjects (SS link to FE-2 screen), actions menu: Reset password (ConfirmDialog → OneTimeSecret), Clear lockout, Deactivate/Reactivate. Results history tab (FE-5).

**API:** BE-1.4 endpoints.

**Tests:** Vitest for create form validation using the shared schema; Playwright flow 1 complete.

**Done when:** an Admin can create, find (by each identifier), edit and reset a student entirely on a phone.

## FE-1.4 Teachers

**Routes:** `/admin/teachers`, `/admin/teachers/new`, `/admin/teachers/[id]`.

**Build:** list and search; create (Teacher ID, first name, last name, phone) → OneTimeSecret showing the Teacher ID and password; profile with assignments and class-teacher role (FE-2 adds the editor), actions: Reset password, Clear lockout, Revoke access (ConfirmDialog explaining that sessions end now and assignments end; offers "Hand over to…" teacher picker in the same dialog), Restore.

**API:** BE-1.5, plus BE-2.3 handover when available.

## FE-1.5 Admins (Super Admin only)

**Routes:** `/admin/admins`.

**Build:** list (username, name, status), create (username, display name) → OneTimeSecret, reset password, revoke/restore; limit message when 3 active Admins exist.

## FE-1.6 Own profile and audit log

**Routes:** `/teacher/profile`, `/student/profile`, `/admin/audit` (ADMIN, SUPER_ADMIN).

**Build:** read-only profile pages with "Change password"; audit log table with filters (actor, action, date range), before/after shown as a readable diff for `score.changed`.

---

## Phase exit criteria

- Playwright flow 1 passes in CI.
- All screens checked at 360, 768 and 1280 px.
