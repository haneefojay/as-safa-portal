# ADR-0008: Academic data model and history

- **Status:** Proposed (working default)
- **Date:** 2026-12-02
- **Deciders:** Haneef (Q2, Q3, Q5, Q17, Q22, Q23 open)
- **Related:** brief §5.2–5.4, §5.9, §6; `docs/architecture/data-model.md`

## Context

Results must stay correct after promotion. SS students choose subjects; other classes offer all class subjects. Teachers change during the year.

## Decision

- **Everything academic is keyed by session.** `Enrollment(student, session, class, department?)` is the anchor: one per student per session. Results, comments and promotion decisions reference the **enrollment**, not the student directly, so a student's class at the time of the result is never lost.
- **Class subjects per session:** `ClassSubject(class, subject, session)`. Non-SS classes: every enrolled student offers every class subject (derived, not stored per student). SS classes (`level = SSS`): `ClassSubject` is the list of *available* subjects, and `StudentSubject(enrollment, subject)` stores what each student offers.
- **Choose-one groups:** `SubjectGroup(class, session, name)` with `SubjectGroupMember(group, subject)`. Rule: a student may offer at most one subject per group (hard validation). If a student offers none from a group, show a warning, not an error.
- **Departments:** `Department` table (Science, Business, Humanities: the Ministry of Education names, loaded by the starter catalogue, `pnpm db:catalogue`). Stored on `Enrollment.departmentId`, editable, does not drive subjects.
- **Teaching:** `TeachingAssignment(teacher, class, subject, session, startedAt, endedAt?)`. At most one active row per (class, subject, session), enforced by a partial unique index `WHERE endedAt IS NULL`. `ClassTeacherAssignment(teacher, class, session, startedAt, endedAt?)`, one active per (class, session).
- **Handover:** revoking a teacher ends all their active assignments (`endedAt = now()`). "Hand over to" moves them to a new teacher by ending the old rows and creating new ones. Results keep `enteredById` / `updatedById` and the audit log keeps history.
- **Changing a student's subjects mid-term:** allowed while unpublished. Removing a subject that has scores is blocked unless the Admin confirms; the scores are soft-deleted (kept in the audit log).
- **Status fields:** `Student.status` ACTIVE | GRADUATED | WITHDRAWN. `Enrollment.status` ACTIVE | COMPLETED. Graduated students keep read access to their published results (Q17 default).
- **Sessions and terms:** `AcademicSession(name unique, startDate, endDate)`, `Term(session, number 1–3, startDate, endDate, nextTermBegins?)`. Exactly one active term, enforced by a partial unique index on `Term(isActive) WHERE isActive`. Activating a term deactivates the previous one in the same transaction.
- **Class levels:** enum `EARLY_YEARS | PRIMARY | JSS | SSS` on `SchoolClass`, plus `sortOrder` for display and for "next class" suggestions in promotion.
- **Arms:** separate classes (Q23 default).

## Consequences

- Good: history is correct by construction; promotion is just creating next session's enrollments.
- Bad: queries join through `Enrollment`; add indexes on `(sessionId, classId)` and `(studentId, sessionId)`.
- Follow-up: the full table list is in `docs/architecture/data-model.md`.

## Amendments

- 2026-12-04 (approved by Haneef): department names changed from Science, Arts, Commercial to Science, Business, Humanities.
