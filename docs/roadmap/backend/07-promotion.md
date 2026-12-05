# BE-7: Promotion and session rollover

- **Goal:** at the end of a session, Admins record each student's outcome (promoted, repeating, graduated, withdrawn) and the system creates the next session's enrollments. History stays intact.
- **Target:** 19–21 Dec 2026 (after M2). Not needed for first-term results, but in scope for sign-off.
- **Depends on:** BE-2 (enrollments), BE-4 (results history must remain readable).
- **Read first:** ADR-0008, brief §5.9.
- **Open questions:** Q17 (SS3 end).
- **Pairs with:** FE-7.
- **Out of scope reminder:** no automatic promotion rules or criteria (brief §9). The platform records the school's decision only.

---

## BE-7.1 Recording decisions

**Data model:** `PromotionDecision`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/sessions/:sessionId/promotion?classId=` | ADMIN, SUPER_ADMIN | Students of the class with their decision (if any), suggested next class (next `sortOrder` class of the next level; SS3 suggests GRADUATED), and their third-term average for reference (display only, no rule) |
| PUT | `/sessions/:sessionId/promotion` | ADMIN, SUPER_ADMIN | `{ decisions: [{ enrollmentId, outcome, nextClassId? }] }` bulk upsert |
| POST | `/sessions/:sessionId/promotion/mark-all` | ADMIN, SUPER_ADMIN | `{ classId, outcome: "PROMOTED", nextClassId }` convenience; Admin then changes exceptions |
| GET | `/sessions/:sessionId/promotion/summary` | ADMIN, SUPER_ADMIN | Decided, applied and total per class (FE-7.1 class list with progress). Added in BE-7.1 (Haneef, 5 Dec 2026) |

**Rules:** PROMOTED and REPEATED need `nextClassId` (REPEATED defaults to the same class); GRADUATED and WITHDRAWN have none. Decisions editable until applied (409 `PROMOTION_APPLIED`); mark-all leaves applied decisions alone. The next class must exist and be active. Only active students are listed and can be decided, except that a student withdrawn after their decision stays listed and can be recorded as Withdrawn. The suggestion skips other arms of the same class and prefers the same arm letter (Q23). Audit `promotion.recorded`.

**Tests:** validation per outcome; mark-all then override one student; teacher → 403.

## BE-7.2 Applying the rollover

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/sessions/:fromId/rollover/preview?toSessionId=` | ADMIN, SUPER_ADMIN | Counts per next class, students without a decision, conflicts (already enrolled in target session) |
| POST | `/sessions/:fromId/rollover` | ADMIN, SUPER_ADMIN | `{ toSessionId }` + `Idempotency-Key`: applies all decisions |

**Rules**
- Preconditions: target session exists and starts after the source (else 400); every active enrollment of the source session has a decision (else 409 `PROMOTION_DECISIONS_MISSING` listing them); no conflicts (else 409 `ROLLOVER_CONFLICT`). A conflict is a student already enrolled in the target session in a class other than their decision's (or at all, when graduated or withdrawn), or a student withdrawn after a Promoted or Repeating decision. Already enrolled in the decided class is not a conflict: that enrollment is kept.
- In chunks per class, in transactions: mark source enrollments COMPLETED; for PROMOTED/REPEATED create target enrollments (department copied for SS → SS; JSS3 → SS1 has no department until the Admin sets it with `PATCH /enrollments/:id`, Haneef, 5 Dec 2026; SS subjects **not** copied automatically, the Admin chooses them again with "copy previous" from BE-2.4, as brief §5.9 says); GRADUATED → `Student.status = GRADUATED`; WITHDRAWN → `Student.status = WITHDRAWN`, user REVOKED.
- Re-running is safe: already-applied decisions are skipped (`appliedAt`). Audit per student (`enrollment.changed`, `student.updated`, `user.revoked`) and one `promotion.applied` per class (ADR-0009 amendment, 5 Dec 2026).
- Teaching assignments and class teachers are **not** copied automatically; offer `POST /sessions/:toId/assignments/copy-from` `{ fromSessionId }` as a convenience for the Admin. It skips and reports rows whose teacher has left, whose class is deactivated, whose subject is not yet a class subject in the new session (copy class subjects first), or that already have an active teacher there.

**Tests:** full rollover on seed data: counts match; past session's results and report cards still load for promoted students; graduated student can still log in and see old published results; second run does nothing.

---

## Phase exit criteria

- On a copy of the seed, roll 2026/2027 into 2027/2028 and verify a JSS1 student is in JSS2 with their JSS1 results still visible.
