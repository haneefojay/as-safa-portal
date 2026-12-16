# BE-2: Academic structure and SS subject selection

- **Goal:** Admins can set up sessions, terms, classes, subjects, departments, SS subject lists and teacher assignments. Teachers see exactly their assignments.
- **Target:** 5–7 Dec 2026. Part of **M1 (8 Dec)**.
- **Depends on:** BE-1.
- **Read first:** ADR-0007, ADR-0008, `docs/architecture/data-model.md`.
- **Open questions:** Q2, Q3, Q5, Q15, Q17, Q22, Q23.
- **Pairs with:** FE-2.

---

## BE-2.1 Sessions and terms

**Data model:** `AcademicSession`, `Term` (partial unique index for one active term).

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/sessions` | ADMIN, SUPER_ADMIN | List with terms |
| POST | `/sessions` | ADMIN, SUPER_ADMIN | `{ name, startDate, endDate }`; creates three terms (First, Second, Third) with null dates to fill in |
| PATCH | `/sessions/:id` | ADMIN, SUPER_ADMIN | Edit dates/name |
| PATCH | `/terms/:id` | ADMIN, SUPER_ADMIN | Dates, `nextTermBegins` |
| POST | `/terms/:id/activate` | ADMIN, SUPER_ADMIN | Make this the active term (deactivates the previous in one transaction); session becomes CURRENT |
| GET | `/academic-context` | Any logged in | `{ activeSession, activeTerm }` (used by every screen) |

**Rules:** session name format `YYYY/YYYY` with consecutive years; term dates inside session dates and non-overlapping; cannot activate a term with missing dates. Activating a term does not change publications.

**Tests:** only one active term after concurrent activations (run two requests in parallel; one wins, DB constraint holds); validation of overlapping dates.

## BE-2.2 Classes, departments, subjects

**Data model:** `SchoolClass`, `Department`, `Subject`, `ClassSubject`, `SubjectGroup`, `SubjectGroupMember`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET/POST | `/classes` | ADMIN, SUPER_ADMIN | List (ordered by `sortOrder`), create `{ name, level, sortOrder }` |
| PATCH | `/classes/:id` | ADMIN, SUPER_ADMIN | Edit, deactivate |
| DELETE | `/classes/:id` | SUPER_ADMIN | A class never used (no students, published results or promotion into it), with its setup; 409 otherwise (ADR-0025, 16 Dec 2026) |
| GET/POST | `/departments` | ADMIN, SUPER_ADMIN | |
| PATCH | `/departments/:id` | ADMIN, SUPER_ADMIN | |
| DELETE | `/departments/:id` | ADMIN, SUPER_ADMIN | A department no student was ever placed in; 409 otherwise (ADR-0025, 16 Dec 2026) |
| GET/POST | `/subjects` | ADMIN, SUPER_ADMIN | Catalogue |
| PATCH | `/subjects/:id` | ADMIN, SUPER_ADMIN | Edit, deactivate |
| GET | `/classes/:id/subjects?sessionId=` | ADMIN, SUPER_ADMIN | Subjects for class in session (defaults to current session) |
| PUT | `/classes/:id/subjects` | ADMIN, SUPER_ADMIN | `{ sessionId, subjects: [{ subjectId, sortOrder }] }` replaces the list |
| POST | `/classes/:id/subjects/copy-from` | ADMIN, SUPER_ADMIN | `{ fromSessionId, toSessionId }` convenience |
| GET/POST | `/classes/:id/subject-groups` | ADMIN, SUPER_ADMIN | SS only: `{ sessionId, name, subjectIds[] }` |
| PATCH/DELETE | `/subject-groups/:id` | ADMIN, SUPER_ADMIN | |

**Rules**
- Removing a subject from a class that already has results in that session → 409 `SUBJECT_HAS_RESULTS` unless `force: true` (then results soft-deleted, audited).
- Subject groups only on `SSS` classes; group members must be in the class's subject list for that session; a subject can be in at most one group per class+session.
- Deactivated subjects and classes stay in history but disappear from pickers.

**Tests:** class subject replacement; group validation; deactivated subject hidden from `GET /subjects?active=true`.

## BE-2.3 Teaching assignments and class teachers

**Data model:** `TeachingAssignment`, `ClassTeacherAssignment` (partial unique indexes).

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/teaching-assignments` | ADMIN, SUPER_ADMIN | Filters: `sessionId`, `teacherId`, `classId`, `subjectId`, `active` |
| POST | `/teaching-assignments` | ADMIN, SUPER_ADMIN | `{ teacherId, classId, subjectId, sessionId }`. If another teacher is active for that slot → 409 with that teacher's name, unless `replace: true` (ends theirs) |
| POST | `/teaching-assignments/bulk` | ADMIN, SUPER_ADMIN | `{ teacherId, sessionId, items: [{ classId, subjectId }] }` (e.g. Chemistry in SS1–SS3 in one go) |
| POST | `/teaching-assignments/:id/end` | ADMIN, SUPER_ADMIN | Sets `endedAt` |
| GET | `/classes/:id/class-teacher?sessionId=` | ADMIN, SUPER_ADMIN | `{ classTeacher \| null }`, the active class teacher (defaults to current session). Added for FE-2.3's Teachers tab (Haneef, 4 Dec 2026) |
| PUT | `/classes/:id/class-teacher` | ADMIN, SUPER_ADMIN | `{ teacherId, sessionId }` (ends the previous one) |
| POST | `/teachers/:id/handover` | ADMIN, SUPER_ADMIN | `{ toTeacherId, sessionId }`: moves all active assignments and class-teacher role to the new teacher (one transaction, audited) |
| GET | `/me/assignments` | TEACHER | Own active assignments for the current session with class, subject, student count (withdrawn students not counted, matching completion; changed 5 Dec 2026), and score completion for the active term (completion filled in BE-4); past terms open for corrections as `editWindows` (Q28, BE-4) |
| GET | `/me/class-teacher` | TEACHER | Classes where the user is class teacher (current session) |
| GET | `/me/classes/:classId/students` | TEACHER | Read-only class list for FE-2.5 (current session): student ID, names and Admission Number only. Only for a class where the user has an active assignment or is class teacher; any other class → 404 (`PolicyService.assertCanViewClassList`) |

**Rules:** subject must be in the class's subject list for that session; teacher must be ACTIVE. `POST /teachers/:id/revoke` (BE-1.5) now ends all active assignments in the same transaction.

**Tests:** a teacher reads the list of a class they teach or are class teacher of, gets 404 for any other class, and sees no phone, address or date of birth; the brief's example: one teacher, class teacher of SS1, Chemistry in SS1/SS2/SS3 → `/me/assignments` returns exactly those three; second teacher on SS2 Chemistry → 409; handover moves everything; revoked teacher has no active assignments.

## BE-2.4 Enrollments and SS subject selection

**Data model:** `Enrollment`, `StudentSubject`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/classes/:id/students?sessionId=` | ADMIN, SUPER_ADMIN | Students enrolled, with department and subject count (SS) |
| POST | `/enrollments` | ADMIN, SUPER_ADMIN | `{ studentId, sessionId, classId, departmentId? }` |
| PATCH | `/enrollments/:id` | ADMIN, SUPER_ADMIN | Change class (same session, only if no results yet, else 409) or department |
| GET | `/enrollments/:id/subjects` | ADMIN, SUPER_ADMIN | SS: offered + available + groups; non-SS: derived class subjects (read only) |
| PUT | `/enrollments/:id/subjects` | ADMIN, SUPER_ADMIN | SS only: `{ subjectIds[] }` |
| GET | `/classes/:id/subject-matrix?sessionId=` | ADMIN, SUPER_ADMIN | SS: students × available subjects with ticks (for fast bulk ticking). Each row has `previousSubjectIds`: last session's subjects this class still offers, for FE-2.3's "Copy previous session" as a local edit (Haneef, 4 Dec 2026) |
| PUT | `/classes/:id/subject-matrix` | ADMIN, SUPER_ADMIN | `{ sessionId, rows: [{ enrollmentId, subjectIds[] }] }` validates every row, all-or-nothing, returns per-row errors (400 `VALIDATION_FAILED`, `details` paths `['rows', i, 'subjectIds']`, including group conflicts) |
| POST | `/enrollments/:id/subjects/copy-previous` | ADMIN, SUPER_ADMIN | Copy subjects from the previous session's enrollment (only subjects still available) |

**Rules**
- `POST /students` (BE-1.4) now requires `classId` (+ `departmentId` for SS) and creates the enrollment for the current session in the same transaction.
- SS subjects: must be in the class's list; at most one per group (`SUBJECT_GROUP_CONFLICT`); response includes `warnings` for groups with none chosen.
- `PUT /enrollments/:id/subjects` on a non-SS class → 400 `SUBJECTS_DERIVED_FOR_CLASS`.
- Removing an SS subject with results follows the same `force` rule as BE-2.2.
- Helper used everywhere: `EnrollmentService.subjectsOffered(enrollmentId)` returns derived or explicit subjects. Results, report cards and score sheets must use this helper.

**Tests:** non-SS students automatically offer every class subject; SS student with Agric + Fishery in the same group → 409; matrix update with one bad row returns that row's error and saves nothing; teacher's score sheet (BE-4) will rely on `subjectsOffered`, so add unit tests for it now.

## BE-2.5 Seed data

Update the seed (`apps/api/src/scripts/seed.ts`, school data in `seed-school.ts`) with the realistic dataset described in `docs/testing/testing-strategy.md` (classes Nursery 1 to SS3, subjects, departments, groups, teachers with assignments incl. the multi-class Chemistry teacher, students with enrollments and SS subject lists).

The subjects and departments live in `apps/api/src/scripts/starter-catalogue.ts`, which `pnpm db:catalogue` also loads on its own at go-live (BE-9.5): a list to pick from, attached to no class.

---

## Phase exit criteria

- Admin can set up 2026/2027 with First Term active, all classes, subject lists, SS groups, and assign teachers.
- A teacher logging in sees only their assignments; access-matrix tests prove a teacher cannot read another class's student list.
- `subjectsOffered` is correct for SS and non-SS students.
- **M1 demo-ready** together with BE-3 and FE-1 to FE-3.
