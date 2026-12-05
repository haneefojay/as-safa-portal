# BE-4: Results entry, review and publish

- **Goal:** teachers enter scores and comments for their assignments only; Admins see completeness, review each student's report card data, and publish or unpublish per class per term; students see their published results.
- **Target:** 9–12 Dec 2026. Part of **M2 (18 Dec)**. **Highest priority in the project.**
- **Depends on:** BE-2 (enrollments, assignments, `subjectsOffered`).
- **Read first:** ADR-0010, ADR-0007, ADR-0009, ADR-0004 (idempotency, 423).
- **Open questions:** Q8, Q9, Q10, Q13, Q18.
- **Pairs with:** FE-4.

---

## BE-4.1 Scoring library, grade bands and settings

**Shared (`packages/shared/src/scoring.ts`, `grading.ts`, `ranking.ts`, `settings.ts`)**
- `componentState(value, absent)` → `"scored" | "absent" | "empty"`.
- `computeTotal(result)`, `isComplete(result)`.
- `gradeFor(total, bands)` → `{ grade, remark }`; `validateBands(bands)` (no gaps, no overlaps, covers 0–100).
- `studentAverage(totals[])` (2 dp, half-up), `rankCompetition(items, key)` → positions 1, 2, 2, 4; incomplete students excluded.
- Setting keys with Zod types: `reportCard.showPosition`, `reportCard.showClassAverage`, `reportCard.showGrade`, `reportCard.showPrincipalComment`, `parentLink.requireAdmissionNumber`, `limits.maxAdmins`, `school.name`, `school.address`, `school.motto`, `school.phone`, `sms.resultsTemplate`, `comments.bank` (the comment bank, added 4 Dec 2026). `limits.maxAdmins` can be changed by the Super Admin only (Haneef, 4 Dec 2026).

**Data model:** `GradeBand`, `SchoolSetting`. Seed default bands (Q8) for each level.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/settings` | ADMIN, SUPER_ADMIN | All settings |
| PATCH | `/settings` | ADMIN, SUPER_ADMIN | Partial update, validated per key, audited `settings.changed` |
| GET | `/grade-bands?level=` | ADMIN, SUPER_ADMIN, TEACHER | Bands (teachers need them to show grade while typing) |
| PUT | `/grade-bands` | ADMIN, SUPER_ADMIN | `{ level, bands[] }` replace, validated |
| PUT | `/settings/logo` | ADMIN, SUPER_ADMIN | Multipart `logo` (PNG or JPEG, max 2 MB), re-encoded to PNG, stored as a public file (ADR-0018), audited `settings.changed`. Added 4 Dec 2026 for FE-4.5 |
| GET | `/public/school` | Public | Name, motto, address, phone, logo URL (for login page, parent page, website) |
| GET | `/public/files/logo/:name` | Public | The logo file (long cache; the name changes on each upload) |

**Tests:** exhaustive unit tests for scoring and ranking (ties, all ABS, partial entry, single student, 0 and 100 boundaries, band edges 39/40, 69/70); band validation.

## BE-4.2 Score sheets (teacher)

**Data model:** `Result` with check constraints:
`test1 BETWEEN 0 AND 20`, `test2 BETWEEN 0 AND 20`, `exam BETWEEN 0 AND 60`, `NOT (test1 IS NOT NULL AND test1Absent)` (same for others).

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/score-sheets?classId=&subjectId=&termId=` | TEACHER (scoped), ADMIN, SUPER_ADMIN (read only) | Students offering the subject (via `subjectsOffered`), each with components, total, grade, complete flag; plus `locked`, `lockedReason`, `canEdit` |
| PUT | `/score-sheets` | TEACHER (scoped) | `{ classId, subjectId, termId, rows: [{ enrollmentId, test1, test2, exam, test1Absent, test2Absent, examAbsent, updatedAt }] }` upsert of changed rows only. `updatedAt` is the row's value from the GET (null for a student with no result yet) |

**Rules**
- `PolicyService.assertCanEditScores` (ADR-0007): active assignment for (teacher, class, subject, term.session), term is active (or within an `editableUntil` window), publication not PUBLISHED. Locked → 423 `RESULTS_LOCKED`. No assignment → 404.
- Every `enrollmentId` in `rows` must belong to the class and offer the subject; otherwise 400 with the row index (protects against posting another class's students).
- Validation: whole numbers only (Q18), ranges from `scoring.ts`, a component cannot be both scored and ABS. Partial rows allowed (save as you go).
- Save in one transaction: upsert results, write one `score.changed` audit row per changed result with before/after (skip unchanged rows; no audit noise).
- Optimistic concurrency: each row carries `updatedAt` from the GET; if the DB row changed since, return 409 `STALE_ROW` listing those rows (the UI reloads them). The whole save is rejected, so the UI resends the other rows. Prevents two tabs overwriting each other.
- Students whose status is WITHDRAWN are left off score sheets and completeness counts (working default, 4 Dec 2026), except in a term where they already have a published report card: there they stay on the score sheets, comments, review, broadsheet and report cards, so published positions and averages never change (Q30, Haneef, 5 Dec 2026).
- Response: the saved rows recomputed (total, grade, complete) so the UI can trust the server.
- Admin read access: Admins can view any score sheet; they cannot PUT (brief §4).
- `GET /me/assignments` (BE-2.3) now includes `{ entered, total }` completion for the active term.
- `GET /me/assignments` also lists `editWindows` (Q28, added 5 Dec 2026 with FE-4): each past-term class an Admin reopened (`editableUntil` in the future, not published, term not active) where the teacher still teaches a subject or is the class teacher for that term's session, with `{ classId, className, term: { id, name, sessionName }, editableUntil, subjects[], isClassTeacher }`. The teacher home links to the score sheets and comments with `?termId=`. No migration. Tested in `publish.e2e-spec.ts`.

**Tests**
- Teacher with SS1–SS3 Chemistry can save each; same teacher → SS1 Physics → 404; another teacher's assignment → 404; Admin PUT → 403.
- Range violations (21, -1, 61, 12.5) → 400 with path; scored+absent → 400.
- Student not offering the subject (SS) in rows → 400.
- Published class → 423; after unpublish → editable again.
- Two concurrent saves with stale `updatedAt` → one gets 409.
- Audit rows contain before/after, no audit row for unchanged rows.

## BE-4.3 Comments

**Data model:** `TermComment`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/classes/:classId/terms/:termId/comments` | TEACHER (class teacher), ADMIN, SUPER_ADMIN | Students with comment, plus each student's term average and subject completeness (helps the teacher write) |
| PUT | `/classes/:classId/terms/:termId/comments` | TEACHER (class teacher) | `{ rows: [{ enrollmentId, classTeacherComment, updatedAt? }] }` |
| PUT | `/classes/:classId/terms/:termId/principal-comments` | ADMIN, SUPER_ADMIN | `{ rows: [{ enrollmentId, principalComment, updatedAt? }] }` (only meaningful when the setting is on). Locked only by publishing, not by the term closing |
| GET | `/comment-bank` | TEACHER, ADMIN, SUPER_ADMIN | Short list of suggested comments (seeded, editable later via settings) to speed typing on phones |

**Rules:** `assertCanEditComments`; max 500 chars; trimmed (empty = no comment); same lock and stale-row rules as scores (`updatedAt` is the comment's `classTeacherCommentAt` / `principalCommentAt` from the GET); audited `comment.changed` with `meta.kind` `classTeacher` or `principal`. The GET's average is the mean of the student's complete subjects so far.

**Tests:** non-class-teacher → 404; teacher of a subject in the class but not class teacher → 404 on PUT; locked → 423.

## BE-4.4 Admin review

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/terms/:termId/results-overview` | ADMIN, SUPER_ADMIN | Every class: students, subjects, % scores complete, % comments complete, publication status, `readyToPublish` |
| GET | `/classes/:classId/terms/:termId/review` | ADMIN, SUPER_ADMIN | Per subject: teacher, entered/total, missing students; per student: complete flag, missing items |
| GET | `/report-cards/:enrollmentId/:termId` | ADMIN, SUPER_ADMIN (any status); STUDENT own (published only) | Report card view model (computed live if unpublished, snapshot if published) |

**Rules:** `ReportCardService.buildViewModel(enrollmentId, termId)` is the **single** place that assembles report card data (student details, subjects in class order with components, totals, grades, average, position, class average per subject, comments, next term date, settings flags). BE-5 renderers and BE-6 parent page use it (or its snapshot).

Built on 4 Dec 2026: the shape is `reportCardSchema` in `packages/shared/src/schemas/report-card.ts` (`schemaVersion: 1`, also the snapshot payload). Student details are surname, other names and Admission Number only (no phone, address, birth date or Student ID). A setting that hides position, class average, grade or the principal comment sets the value to `null` and the matching `show` flag to false, so a hidden value never leaves the server. Overview status: `NOT_STARTED` (nothing entered), `IN_PROGRESS`, `READY` (`readyToPublish`: at least one student, every offered subject complete and every student has a class teacher comment), `PUBLISHED` (BE-4.5). In the review, a student is `complete` only when their scores are all in **and** they have a comment.

**Tests:** view model snapshot test with the seed class; position and averages correct with ties; incomplete students show `position: null`.

## BE-4.5 Publish and unpublish

**Data model:** `ResultPublication`, `ReportCardSnapshot`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/classes/:classId/terms/:termId/publication` | ADMIN, SUPER_ADMIN | Status, version, who/when, SMS summary (BE-6) |
| POST | `/classes/:classId/terms/:termId/publish` | ADMIN, SUPER_ADMIN | `{ force?: boolean, forceReason?: string, notifyParents: boolean }` + `Idempotency-Key` |
| POST | `/classes/:classId/terms/:termId/unpublish` | ADMIN, SUPER_ADMIN | `{ reason }` (required, ≥ 10 chars) |
| POST | `/terms/:termId/publish-ready` | ADMIN, SUPER_ADMIN | `{ notifyParents }` + `Idempotency-Key` (added 4 Dec 2026: it will send SMS in BE-6, ADR-0004). Publishes every class with `readyToPublish` (loop of the per-class action, one transaction per class; returns per-class results, `PUBLISHED` or `FAILED` with the error) |
| POST | `/classes/:classId/terms/:termId/edit-window` | ADMIN, SUPER_ADMIN | Past-term correction: `{ until }` (max 7 days), only when unpublished |

**Rules**
- Publish transaction (ADR-0010): lock the publication row (`SELECT … FOR UPDATE`), check completeness → 409 `RESULTS_INCOMPLETE` with details unless `force` + reason; set PUBLISHED, increment `version`; build and store a snapshot per enrolled student; audit `results.published` with counts. BE-6.3 adds parent links and SMS rows **inside this same transaction**; leave an explicit extension point (`PublishService.afterPublishInTx(tx, publication)`), not an event bus.
- Already published → 409 `ALREADY_PUBLISHED`.
- Unpublish: status UNPUBLISHED, audit `results.unpublished` with reason; snapshots kept; parent links stop working (generic page); students see "Results not available".
- `notifyParents: false` is allowed (e.g. republishing after a typo fix).
- Working defaults (4 Dec 2026): a class with no students cannot be published, even forced (409 `RESULTS_INCOMPLETE`); `RESULTS_INCOMPLETE` details list one item per student (`path: ["students", enrollmentId]`). Unpublishing results that are not published → 409 `NOT_PUBLISHED`. Edit window: `until` in the future and at most 7 days ahead (else 400); the active term → 409 `CONFLICT` (teachers can already edit); published → 409 `ALREADY_PUBLISHED`; it creates an UNPUBLISHED publication row with version 0 when none exists; publishing clears it. Principal comments lock while published. `GET /report-cards/...` serves the snapshot of the current version while published.

**Tests:** complete class publishes and creates N snapshots; incomplete → 409 listing missing items; force works and is audited; teacher cannot publish (403); double publish → 409; idempotent replay returns the same body; after unpublish, teacher can edit and Admin can republish (version 2).

## BE-4.6 Student results

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/me/results` | STUDENT | List of terms with published results (session, term, class) |
| GET | `/me/results/:termId` | STUDENT | Published report card view model for that term |

**Rules:** only PUBLISHED; unpublished or never published → 404. Graduated students keep access (Q17). Built on 4 Dec 2026: the list gives `termId`, `termName`, `sessionName`, `className`, `publishedAt`, newest session and term first; both routes serve the snapshot of the current published version only (a student left out of a republish no longer sees the older version; since Q30 a withdrawn student is kept in a republish of a term they were published in). The enrollment always comes from the session, never from the client.

**Tests:** student cannot fetch another student's report card by any route (try `/report-cards/:otherEnrollment/:term` → 404); unpublished → 404.

---

## Phase exit criteria

- With the seed: a teacher fills a full score sheet on a phone-sized viewport (with FE-4), the class teacher writes comments, the Admin sees the class become ready, publishes, and the student sees the report card.
- Access-matrix tests for every BE-4 endpoint pass.
- Scoring, grading and ranking unit tests at 90%+ coverage.
