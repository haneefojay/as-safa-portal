# ADR-0024: Permanently deleting a student record added by mistake

- **Status:** Proposed
- **Date:** 2026-12-16
- **Deciders:** Haneef
- **Related:** brief §4 (Admin: create, edit, revoke access), ADR-0007, ADR-0008, ADR-0009, Q30

## Context

Students could only be deactivated: `POST /students/:id/deactivate` sets `Student.status` to `WITHDRAWN` and `User.status` to `REVOKED`, and keeps every record. That is right for a real student who leaves, but it leaves no way to remove a record that should never have existed: a duplicate, a test entry, or a student added to the wrong school year by mistake. Those records then sit on the system forever. Editing fixes a misspelt name, but not a record with no real student behind it.

Every relation to `Student` and `Enrollment` is `onDelete: Restrict` (ADR-0008), and the audit log is append-only with a `Restrict` foreign key on its actor (ADR-0009). Results must never be lost once entered or published (Q30).

## Decision

Add `DELETE /students/:id` (`StudentsController.delete`, `StudentsService.delete`):

- **Super Admin only** (`@Roles('SUPER_ADMIN')`). Admins deactivate instead (Haneef, 16 Dec 2026).
- **Only a record with no history.** Refused with 409 `CONFLICT` ("… Deactivate them instead.") if any of the student's enrollments has a `Result` (soft-deleted ones included), `TermComment`, `ReportCardSnapshot`, `ParentLink`, `SmsLog` or `PromotionDecision`, or if the student has ever signed in (`User.lastLoginAt` or `passwordChangedAt` set, or any `AuditLog` row with them as actor).
- In one transaction it deletes `StudentSubject`, `Enrollment`, `Student` and `User` rows (`IdempotencyKey` cascades), and records `student.deleted` (`AuditAction.STUDENT_DELETED`) with `before` = Student ID, Admission Number, names and class names. It records no phone, address or date of birth. Earlier audit rows about the student stay as they are.
- After the commit it ends any sessions and deletes the photo file (ADR-0018).
- Web: **Delete permanently** in the student profile's **More actions** menu, shown to the Super Admin only, behind a `ConfirmDialog` with an "I understand this cannot be undone" tick.

Teachers are unchanged: revoked, never deleted.

## Consequences

- Good: mistaken records can be removed, and their Student ID and Admission Number can be used again.
- Good: no result, report card, text or audit trail can be lost through this path; anything with history must still be deactivated.
- Bad: a record that already has a sign-in or a score cannot be deleted even if it was a mistake; it is deactivated and stays under **Withdrawn**.
- Follow-up: `docs/handover/known-limitations.md`, the admin guide and the BE-1 students endpoint table describe the new route.

## Alternatives considered

- **Delete with all history (cascade):** loses results and breaks the audit trail and Q30. Rejected.
- **Admins can delete too:** simpler for the office, but the school wants one person accountable for irreversible removals. Rejected by Haneef.
- **Soft delete (`deletedAt`) on Student:** keeps the identifiers taken and adds a third hidden state beside ACTIVE and WITHDRAWN to filter everywhere. Rejected as more work for no gain over deactivation.
