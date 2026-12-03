# ADR-0007: Authorization: roles plus assignment scope

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §4, §5.4, §7

## Context

Roles alone are not enough. A Chemistry teacher may enter Chemistry scores in SS1, SS2 and SS3 and nothing else. A student sees only their own published results. Mistakes here expose children's data.

## Decision

Two layers, both on the server:

1. **Role check** with a `@Roles(...)` decorator and a global `RolesGuard`. Every controller method must declare its roles or `@Public()`. A unit test scans all routes and fails if any route has neither (see ADR-0017).
2. **Scope check** in the service layer through a `PolicyService` (`src/modules/auth/policy.service.ts`) with explicit methods:
   - `assertCanEditScores(user, { classId, subjectId, termId })`: user is a TEACHER with an **active** TeachingAssignment for (class, subject, term's session), the term is the active term, and the class's results for that term are not published.
   - `assertCanEditComments(user, { classId, termId })`: user is the active class teacher of that class for the term's session; not published.
   - `assertCanViewStudentResults(user, { studentId, termId })`: Admin or Super Admin (any status), or the student themself and the class+term is published.
   - `scopeStudentsForUser(user)`: returns a Prisma `where` fragment; teachers only see students in classes where they have an assignment or are class teacher, and only the fields needed for score entry.
   - Super Admin has every Admin permission (brief §4 "Yes (assumption)").

**Permission matrix** (constants in `packages/shared/src/permissions.ts`)

| Permission | STUDENT | TEACHER | ADMIN | SUPER_ADMIN |
|---|---|---|---|---|
| `results.view.own` | ✓ (published) | | | |
| `scores.edit` | | scoped | | |
| `comments.edit` | | class teacher, scoped | | |
| `principalComment.edit` | | | ✓ | ✓ |
| `reportCards.review` | | | ✓ | ✓ |
| `broadsheet.view` | | ✗ (Q11 default) | ✓ | ✓ |
| `results.publish` / `results.unpublish` | | | ✓ | ✓ |
| `students.manage`, `teachers.manage`, `imports.manage` | | | ✓ | ✓ |
| `academics.manage`, `promotion.manage` | | | ✓ | ✓ |
| `announcements.send` | | ✗ (Q11 default) | ✓ | ✓ |
| `news.manage`, `enquiries.view` | | | ✓ | ✓ |
| `admins.manage` | | | | ✓ |
| `audit.view`, `exports.run` | | | ✓ | ✓ |

**Rules**
- Out-of-scope access returns **404**, not 403, for specific resources (do not confirm existence). List endpoints return only in-scope rows.
- Admins **cannot enter or edit scores** (brief §4). Corrections after publishing: Admin unpublishes, the teacher edits, the Admin publishes again.
- Never trust IDs from the client for scope: always derive the user from the session and re-check in the service.
- Teachers see student names, Admission Numbers and their scores only. No phone numbers, addresses or dates of birth.

## Consequences

- Good: scope rules live in one place and are unit-testable.
- Bad: every feature must remember to call the policy; the e2e "access matrix" tests (ADR-0017) catch omissions.
