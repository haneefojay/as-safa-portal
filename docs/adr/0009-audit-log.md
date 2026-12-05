# ADR-0009: Audit log

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §5.6, §7

## Context

The brief requires an audit log for result edits, publishing, password resets and role changes. Disputes about scores ("who changed my child's exam mark?") must be answerable.

## Decision

- Table `AuditLog(id, at, actorUserId?, actorRole, action, entityType, entityId, before jsonb?, after jsonb?, ip?, requestId, meta jsonb?)`. Append only: the API has no update or delete path for it; the DB user is granted only `INSERT, SELECT` on this table in production (migration sets this when `AUDIT_STRICT_GRANTS=true`).
- Written by `AuditService.record(tx, entry)` **inside the same transaction** as the change, so there is never a change without its audit row.
- Actions (constants in `packages/shared/src/audit-actions.ts`): `auth.login.success`, `auth.login.failed`, `auth.lockout.cleared`, `user.created`, `user.password.reset`, `user.password.changed`, `user.revoked`, `user.restored`, `admin.created`, `admin.revoked`, `student.updated`, `student.loginId.changed`, `teacher.updated`, `assignment.created`, `assignment.ended`, `classTeacher.changed`, `term.activated`, `enrollment.changed` (class or department change), `classSubjects.changed` (a class's subject list replaced or copied), `enrollment.subjects.changed`, `score.changed` (one row per student-subject with before/after of the three components), `comment.changed`, `results.published`, `results.unpublished`, `results.editWindow.granted`, `promotion.recorded`, `announcement.sent`, `import.committed`, `export.downloaded`, `settings.changed`.
- Never store password hashes, passwords, tokens or session IDs in `before`/`after`. Phone numbers are stored masked.
- `auth.login.failed` is written to the log only (pino), not to the table, to avoid unbounded growth; successful logins go to the table.
- Retention: keep for the life of the system (small volume). Admin view: filter by actor, action, entity, date.

## Consequences

- Good: every result change is traceable to a person and a time.
- Bad: score saves write extra rows; batch them with `createMany` inside the save transaction.

## Amendments

- 2026-12-04 (approved by Haneef, BE-2): added `term.activated`, `enrollment.changed` and `classSubjects.changed`. A teacher handover is recorded as `assignment.ended` + `assignment.created` (and `classTeacher.changed`) rows with `meta.handover`.
- 2026-12-04 (approved by Haneef, BE-4): added `results.editWindow.granted` for the past-term correction window (ADR-0010, `POST /classes/:classId/terms/:termId/edit-window`). Grade band and logo changes use `settings.changed` (entity `GradeBand` or `SchoolSetting`); principal comments use `comment.changed` with `meta.kind: "principal"`. Score saves write their `score.changed` rows with one `createMany` (`AuditService.recordMany`).
- 2026-12-05 (approved by Haneef, BE-7): added `promotion.applied`, one summary row per source class of a rollover (entity `AcademicSession`, the source session; `meta` has the target session, the class and the counts). Per student, the rollover writes `enrollment.changed` (`meta.change` `completed` or `created`), `student.updated` (graduated) and `user.revoked` (withdrawn). `promotion.recorded` uses entity `PromotionDecision`. Copying assignments to a new session writes `assignment.created` and `classTeacher.changed` with `meta.copiedFromSessionId`.
