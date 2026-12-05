# ADR-0010: Results lifecycle, scoring, grading and positions

- **Status:** Proposed (working default)
- **Date:** 2026-12-02
- **Deciders:** Haneef (Q8, Q9, Q10, Q13, Q18 open)
- **Related:** brief §5.6, §5.7. The republish SMS sentence is proposed to be superseded by [ADR-0020](0020-republish-texts-changed-results-only.md) (Proposed; status unchanged until Haneef approves)

## Context

Scoring is fixed: Test 1 /20, Test 2 /20, Exam /60. Grading, positions, absence handling and publish granularity are open. Results are the reason the project exists and must ship by M2 (18 Dec).

## Decision

**Storage**
- `Result(enrollmentId, subjectId, termId, test1 smallint?, test2 smallint?, exam smallint?, test1Absent bool, test2Absent bool, examAbsent bool, enteredById, updatedById, updatedAt, deletedAt?)`, unique `(enrollmentId, subjectId, termId)`.
- A component is one of: a whole number in range, **ABS** (absent flag true, score null), or **not entered** (null, flag false). Whole numbers only (Q18 default). DB check constraints enforce ranges and that a component is never both scored and absent.
- Score limits are constants in `packages/shared/src/scoring.ts`: `{ test1: 20, test2: 20, exam: 60 }`. Never hard-code 20/60 elsewhere.

**Computation** (pure functions in `packages/shared/src/scoring.ts`, unit tested, used by API and UI)
- `total = (test1 ?? 0) + (test2 ?? 0) + (exam ?? 0)`, ABS counts as 0.
- `complete = every component is scored or ABS`.
- Grade and remark from the grade bands for the class's level (`GradeBand(level, min, max, grade, remark)`, Admin-editable). Defaults in `open-questions.md` Q8.
- Student term average = mean of subject totals over subjects offered, 2 decimal places, half-up rounding.
- Class position: rank by average within (class, term), competition ranking (1, 2, 2, 4). Students with any incomplete subject are excluded from ranking until complete.
- Subject position and class average per subject are computed for the broadsheet. Each of "show position", "show class average", "show grade" is a school setting (all on by default).
- Computation happens at read time from `Result` rows. At publish time a **snapshot** (`ReportCardSnapshot(enrollmentId, termId, payload jsonb, publicationId)`) is written so a published report card never changes unless unpublished and republished.

**Comments**
- `TermComment(enrollmentId, termId, classTeacherComment, classTeacherId, principalComment?, principalCommentById?)`. Max 500 characters each. The principal comment shows only if the setting `reportCard.showPrincipalComment` is on (Q9 default off).

**Lifecycle (per class per term, Q10 default)**
- `ResultPublication(classId, termId, status: PUBLISHED | UNPUBLISHED, publishedById, publishedAt, unpublishedById?, unpublishedAt?, unpublishReason?, version int)`, unique (classId, termId).
- No row or `UNPUBLISHED` → teachers can edit (active term only). `PUBLISHED` → locked for everyone (423 `RESULTS_LOCKED`).
- Publish preconditions: every enrolled student has complete results for every subject they offer, and a class teacher comment. If not, the API returns 409 `RESULTS_INCOMPLETE` with the list. The Admin can override with `force: true` and a reason (audited); incomplete subjects then print as "—".
- Publish transaction: set publication, write snapshots, create/rotate parent link tokens (ADR-0014), write pending `SmsLog` rows (ADR-0013), write audit. After commit: enqueue SMS jobs.
- Unpublish (Admin, reason required): sets `UNPUBLISHED`, deletes nothing; snapshots stay for history but are no longer served; student and parent views show "Results not available". Republishing increments `version` and creates new snapshots. Republishing does **not** resend SMS by default; the Admin can tick "notify parents again".
- Past terms: scores of a non-active term cannot be edited by teachers. If a past term must be corrected, the Admin unpublishes and temporarily grants an edit window (`ResultPublication.editableUntil`), audited.

## Consequences

- Good: published report cards are stable; computations are shared between UI and PDF.
- Bad: snapshot payloads duplicate data (small).
- Follow-up: when the school sends its template (Q7/Q8), adjust grade bands and the settings, not the code.
