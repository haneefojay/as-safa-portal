# ADR-0020: Republishing texts only the parents of students whose results changed

- **Status:** Proposed
- **Date:** 2026-12-05
- **Deciders:** Haneef
- **Related:** brief §5.7, §5.8; supersedes the republish SMS sentence in ADR-0010; narrows the rotation rule in ADR-0014; ADR-0013 (outbox and dedupe)

## Context

Results are published per class per term (ADR-0010, Q10). An Admin fixes a mistake by unpublishing, letting the teacher correct it, then publishing again. Republishing increments `ResultPublication.version` and writes new `ReportCardSnapshot` rows for every student in the class, so a republish always covers the whole class, even when only one score changed. There is no per-student republish.

ADR-0010 says republishing does **not** text parents by default; the Admin can tick "notify parents again". That leaves two bad options:
- Leave it unticked: the parents of the corrected students are never told, and some will have saved or printed the wrong result.
- Tick it: every parent in the class is texted again (BE-6.3 as written rotates every link and sends one SMS per student). Most of those texts are about results that did not change. Each costs the school money and makes later texts easier to ignore.

Haneef wants the parents of corrected students to be told, with wording that says the results were updated (5 Dec 2026).

Constraints:
- SMS costs money (AGENTS.md): show the count before sending, keep messages GSM-7 and short, never send duplicates.
- ADR-0014 stores only `ParentLink.tokenHash`. The plain token exists only in the text that was sent (`SmsLog.message`), so an existing link cannot be sent again. A new text needs a new token.
- Four weeks, one developer: no new tables.

## Decision

**1. Who is texted on a republish.** When the Admin republishes (version ≥ 2) with `notifyParents: true`, the API texts the parents of:
- **Students whose results changed** against the previous published version, using the new "updated" template; and
- **Students whose parents have never had a results text for this class and term** (no `SmsLog` row with a `dedupeKey` starting `results:<publicationId>:` for that enrollment), using the normal "ready" template. This covers students added to the class since the last version, and classes first published before SMS was switched on.

Nobody else is texted. There is no "text everyone" option; the Admin can still rotate and resend a single student's link (ADR-0014).

**2. What "changed" means.** The new snapshot payload is compared with that enrollment's snapshot from the previous version (`ReportCardSnapshot` with `version = new version − 1`). A student's results have changed if any value printed for that student alone differs:
- the set of subjects;
- for each subject (matched by `subjectId`): `test1`, `test2`, `exam`, `total`, `grade`, `remark`;
- `summary.average`, `summary.complete`;
- `comments.classTeacher`, `comments.principal`.

Values that move because of other students or school-wide settings are **not** compared: `summary.position`, `summary.outOf`, `subjects[].classAverage`, `gradeKey`, `school`, `show`, `generatedAt`, `publication`. Without that rule, one corrected score would change positions and class averages across the class and text every parent. A grade that changes because the grade bands were edited **does** count, because that student's card now prints a different grade.

The comparison is a pure function, `changedReportCards(previous, next)`, in `apps/api/src/modules/results/report-card-diff.ts`, with unit tests. The publish transaction and the publish SMS preview both use it.

**3. The message.** A new setting `sms.resultsUpdatedTemplate` (text, max 320), default `{firstName}'s {term} results have been updated: {link}`. Placeholders, GSM-7 cleaning and segment counting are the same as `sms.resultsTemplate` (ADR-0013). Edited with the other SMS settings.

**4. Links.** For each student texted, revoke their active `ParentLink` for (enrollment, term) and create a new one (as ADR-0014 does today). Links of students who are not texted are left alone. They keep working and show the new version, because the public endpoint serves the current published snapshot.

**5. Dedupe.** Unchanged from BE-6.3: one `SmsLog` row per student per version, `kind = RESULTS_LINK`, `dedupeKey = results:<publicationId>:<version>:<enrollmentId>`. A student gets at most one results text per version, either "ready" or "updated". A retried publish (same idempotency key) sends nothing new.

**6. The publish dialog and preview.**
- First publish (version 1): unchanged. "Text parents" is ticked; one text per student.
- Republish: "Text parents" is **ticked by default** when there is at least one recipient. It says, for example, "3 students' results changed. Text their parents? 3 texts, about 3 units", and lists the students. With no recipients, the box is disabled with "No student's results changed, so no texts will be sent."
- BE-6.3's publish SMS preview returns `{ recipients, updated, firstTime, changedStudents: [{ enrollmentId, name }], skipped, encoding, segments, estimatedUnits, sampleMessage, warnings[] }`. It compares the report cards as they would be published now with the current version's snapshots.

**7. Audit.** The `results.published` audit row's metadata records `notifyParents` and the counts texted, `{ updated, firstTime }` (no names, no phone numbers).

## Consequences

- Good: parents of corrected students are told, with honest wording, and nobody else pays for a text. The cost is shown before sending.
- Good: no new table, no schema migration. It uses `ReportCardSnapshot`, `ParentLink`, `SmsLog` and one new setting.
- Bad: a parent whose child's **position** moved only because another student's score was corrected is not texted. They see the new position if they open the link they already have.
- Bad: a parent who is texted again gets a new link, and the link in their first text stops working ("This link is not valid…"). Accepted, because the new text carries the new link.
- Bad: more logic in the publish transaction. The diff function and both templates need tests.
- Follow-up (BE-6.3): build items 1 to 7: the diff function and its unit tests; the "never texted" check; the new setting in `packages/shared/src/settings.ts` with its default; the preview fields; and these tests:
  - republish with one corrected score texts one parent with the updated template;
  - a position-only change texts nobody;
  - a student added since v1 gets the ready template;
  - republish with no changes sends nothing;
  - a retried publish sends nothing new.
- Follow-up (FE-6, `docs/roadmap/frontend/06-sms-and-parent-links.md` FE-6.1b): the FE-4.4 publish dialog's republish default changes from unticked to ticked-when-there-are-recipients, with the count and list from the preview. Add the template to the SMS settings.
- Follow-up (docs, once Accepted): mark the republish sentence of ADR-0010 and the rotation line of ADR-0014 as superseded by this ADR. Update the BE-6.3 phase file, whose test "republish with `notifyParents: true` rotates links and sends new SMS" becomes "texts only changed and never-texted students".

## Alternatives considered

- **Keep ADR-0010 (no text by default on republish):** parents of corrected students are usually never told, and the wrong result stays printed at home.
- **Text every parent again on republish:** easy, but it costs one SMS per student for a one-score fix, and most parents get a confusing "updated" message about results that did not change.
- **Keep each parent's existing link and text it again:** impossible without storing plain tokens. ADR-0014 deliberately stores only the hash, and storing tokens would weaken it.
- **Compare everything in the snapshot, including position and class average:** one correction changes those for the whole class, so this becomes "text everyone" in practice.
- **Republish a single student:** breaks the per-class publication and version model (ADR-0010, Q10). Bigger change, out of proportion to the problem.
