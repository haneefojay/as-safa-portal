# ADR-0025: Deleting a class or department added by mistake

- **Status:** Proposed
- **Date:** 2026-12-16
- **Deciders:** Haneef
- **Related:** brief §4 (academic structure), ADR-0008, ADR-0009, ADR-0010, ADR-0024, Q30

## Context

Classes could only be deactivated (`PATCH /classes/:id { isActive: false }`), and departments could only be added and renamed. Departments were treated as a fixed starter list (Science, Business, Humanities), so nothing was built to remove one. A class or department created by mistake (a typo, a duplicate arm, a department the school does not run) therefore stays forever. Class and department names are unique, so the mistaken one also blocks its name until someone renames it.

Every relation to `SchoolClass` and `Department` is `onDelete: Restrict`. Results, report cards and publications hang off enrollments and publications, and must never be lost (ADR-0008, ADR-0010, Q30).

## Decision

**Classes.** Add `DELETE /classes/:id` (`ClassesController.delete`, `CatalogueService.deleteClass`):

- **Super Admin only** (`@Roles('SUPER_ADMIN')`), like student delete (ADR-0024).
- **Only a class never used.** Refused with 409 `CONFLICT` ("… Deactivate it instead.") if any `Enrollment` in any session places a student in it, if a `ResultPublication` for it was ever published (`version > 0`), or if a `PromotionDecision` names it as `nextClass`.
- Its setup goes with it, in one transaction: `TeachingAssignment`, `ClassTeacherAssignment`, `SubjectGroup` (members cascade), `ClassSubject` and never-published `ResultPublication` rows (an edit window opened on an empty class leaves one). The class row is locked `FOR UPDATE` first, so a student placed in it at the same moment waits, then the delete is refused.
- Audited as `class.deleted` (`AuditAction.CLASS_DELETED`, entity `SchoolClass`) with `before` = name, level, order, active flag and counts of the setup rows removed.

**Departments.** Add `DELETE /departments/:id` (`DepartmentsController.delete`, `CatalogueService.deleteDepartment`):

- **Admin and Super Admin**, the same roles that add and rename departments. A department is only a label (Science, Business), so deleting an unused one loses nothing.
- **Only a department no student was ever placed in.** Refused with 409 `CONFLICT` if any `Enrollment` in any session uses it; the message says how many and suggests renaming or moving those students first.
- Audited as `department.deleted` (`AuditAction.DEPARTMENT_DELETED`, new entity `Department`) with `before` = name.
- No `isActive` flag for departments: delete covers the mistake, and rename covers a change of name.

**Imports.** A staged import can name a class or department that is deleted before it is committed. The commit now skips such rows ("… was deleted after the file was checked.") instead of failing the whole chunk.

**Web.** On **Classes**, **More actions** for a class has **Delete permanently** for the Super Admin, behind a `ConfirmDialog` with an "I understand this cannot be undone" tick. On **Departments**, each row has a delete button behind a `ConfirmDialog`. When the API refuses, the dialog shows its reason.

## Consequences

- Good: a class or department added by mistake can be removed, and its name used again.
- Good: no student, result, report card or promotion can be lost this way; anything used must still be deactivated (classes) or renamed (departments).
- Bad: a class used once, even by one student who was then moved, can no longer be deleted; it is deactivated instead.
- Follow-up: the BE-2 endpoint table and the admin guide describe the new routes.

## Alternatives considered

- **Deactivate departments (`isActive`):** needs a migration and a filter in every department picker, and keeps the mistaken name taken. Rejected in favour of delete-if-unused.
- **Delete a used class, moving its history elsewhere:** breaks results and publications that belong to the class. Rejected.
- **Admins can delete classes too:** a class carries more setup (subjects, teachers) than a department; one accountable person for that removal matches ADR-0024. Kept Super Admin only.
