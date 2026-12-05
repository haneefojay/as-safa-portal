# BE-6: SMS, parent results links and announcements

- **Goal:** publishing texts each parent a short link to their ward's published results; Admins send announcements by SMS with a cost preview; every SMS is logged with status; no duplicates.
- **Target:** 14–17 Dec 2026. Part of **M2 (18 Dec)**. Results links first, announcements second.
- **Depends on:** BE-4.5 (publish extension point), BE-0 (`JobQueue`).
- **Read first:** ADR-0013, ADR-0014, ADR-0010.
- **Open questions:** Q11 (who sends announcements), Q12 (provider), Q19 (second check on parent link).
- **Pairs with:** FE-6.
- **Notes from the build (5 Dec 2026):**
  - Retry (`POST /sms-logs/:id/retry`, `/sms-logs/retry-failed`) re-queues `FAILED` rows only. An `UNDELIVERABLE` row returns 409 `SMS_NOT_RETRYABLE`: correct the phone, then use "Resend results link" (Haneef, 5 Dec).
  - Parent page (Haneef, 5 Dec): the JSON (`publicReportCardSchema`) has no ids and no Admission Number; the PDF is the normal published PDF, which prints it.
  - Resend is audited as `parentLink.resent`, with the phone masked (approved 5 Dec).
  - The verify cookie (`asafa_plv`, 30 min) is an opaque random value stored in Redis and mapped to the link, not a signed value: there is no signing secret in env (ADR-0005 uses opaque values too).
  - The delivery webhook is the only route with `@SkipCsrf()`: a provider cannot send `X-Requested-With`. The secret in the path protects it, and request logs mask it, as they mask parent tokens (`safeLogUrl`). Nginx access logs for `/r/` are a BE-9 item.
  - Data model: `SmsLog.enrollmentId` (RESULTS_LINK rows) makes the ADR-0020 "never texted" check and the student name in the log simple queries. `Announcement` has no `status` column: `SENDING`/`DONE` comes from its SMS counts, so the worker never updates it.
  - SMS log rows include `studentName` (RESULTS_LINK only; Admins only) for the class SMS panel.
  - Students skipped for an invalid parent phone: names in the publish preview (`skipped`), count in `publication.sms.skipped` and in the audit meta (`smsSkipped`). There is no separate `smsSkipped` list in the publish response.
  - Announcements: the message must be 1–640 characters **and** at most 4 SMS units after GSM cleaning (4 GSM units are 612 characters, so both limits apply). Recipients leave out phones that are not valid Nigerian mobile numbers.
  - The real provider adapter waits for Q12; only `FakeSmsProvider` exists. See `docs/ops/sms.md`.
  - For FE-6: the Fake provider's inbox is in the worker's memory, so a Playwright test cannot read it. Read the link from the database or the SMS log (the log masks the token), or add an opt-in `FAKE_SMS_OUTBOX_FILE` (refused in production by env validation) in FE-6. That is new env, so ask Haneef first.
- **Added in FE-6 (Haneef approved, 5 Dec 2026):**
  - `FAKE_SMS_OUTBOX_FILE`: the Fake provider appends each text it sends to this file (one JSON line); refused when `NODE_ENV=production`. The CI `playwright` job starts the worker with it.
  - `GET …/publication` returns the publication `id` (null before the first publish): the SMS log's `sourceId` for results texts, so the class SMS panel can list them and "Retry failed".
  - SMS log rows return `enrollmentId`, `classId` and `termId` (RESULTS_LINK only, Admins only; class and term are the publication's), so an UNDELIVERABLE row links to the student's results page to "Resend results link".

---

## BE-6.1 SMS core: outbox, provider adapter, worker

**Data model:** `SmsLog`.

**Shared:** `packages/shared/src/sms.ts`: `toGsmSafe(text)` (replace curly quotes, dashes, ellipsis, non-breaking spaces), `countSegments(text)` → `{ encoding: "GSM7" | "UCS2", characters, segments }`.

**Do**
- `SmsProvider` interface and `FakeSmsProvider` (records messages in memory and logs a masked line; can be told to fail N times or return permanent failure for tests).
- `SmsService.createOutboxRows(tx, rows)` (uses `createMany` with `skipDuplicates` on `dedupeKey`) and `SmsService.enqueue(ids)` (via `JobQueue`, `jobId = id`).
- Processor `sms.send` on queue `sms`: re-read row; skip unless PENDING/QUEUED; call provider; update status, `attempts`, `providerMessageId`, timestamps; classify errors (permanent → UNDELIVERABLE, temporary → throw for BullMQ retry; after final attempt → FAILED).
- Rate limiter from `SMS_RATE_PER_SECOND`; concurrency 1.
- Recovery processor `sms.recover` (repeatable every 5 min on `maintenance`).
- Real provider adapter: **blocked on Q12**. Write it the day the school's account exists: implement `send`, delivery report parsing, `getBalance` if available; contract test against the provider's sandbox if one exists.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/sms-logs` | ADMIN, SUPER_ADMIN | Filter by `kind`, `sourceId`, `status`, date; phone masked; message masked for RESULTS_LINK (token replaced with `•••`) |
| GET | `/sms-logs/summary?kind=&sourceId=` | ADMIN, SUPER_ADMIN | Counts by status |
| POST | `/sms-logs/:id/retry` | ADMIN, SUPER_ADMIN | Re-queue a FAILED row (not UNDELIVERABLE unless phone was corrected) |
| POST | `/sms-logs/retry-failed` | ADMIN, SUPER_ADMIN | `{ kind, sourceId }` re-queue all FAILED for a publish or announcement. `kind: ANNOUNCEMENT` is SUPER_ADMIN only (Q11, 5 Dec 2026); so is `POST /sms-logs/:id/retry` on an announcement text |
| GET | `/sms/balance` | ADMIN, SUPER_ADMIN | Provider balance if supported, else `null` |
| POST | `/public/sms/delivery/:provider/:secret` | Public (secret) | Delivery reports → DELIVERED / UNDELIVERABLE |

**Tests:** duplicate enqueue of the same id sends once; worker crash simulation (row left QUEUED) → recovery re-sends once; temporary failure retried then SENT; permanent failure → UNDELIVERABLE without retry; segment counting (159/160/161 GSM chars, one emoji → UCS2); token masked in list response; webhook with wrong secret → 404.

## BE-6.2 Parent results links

**Data model:** `ParentLink`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/public/results/:token` | Public (rate limited) | Published snapshot subset (ADR-0014) or generic 404 |
| GET | `/public/results/:token/pdf` | Public (rate limited) | PDF of the same report card |
| POST | `/public/results/:token/verify` | Public | Only when `parentLink.requireAdmissionNumber` is on: `{ admissionNumber }` → sets a short-lived signed cookie for that token (30 min) |
| POST | `/enrollments/:enrollmentId/terms/:termId/parent-link/resend` | ADMIN, SUPER_ADMIN | Rotate token and send one SMS to the current parent phone (e.g. after correcting the number) |

**Rules**
- Token generation and hashing in `ParentLinkService` (16 bytes → base62, 22 chars; store sha256).
- Lookup by hash; check not revoked, publication PUBLISHED and version matches or newer snapshot exists; return snapshot subset: school name, student full name, class, session, term, subjects with components/total/grade/remark, total, average, position (if enabled), comments, next term date. **No** IDs, phone, address, DOB, Student ID.
- Update `lastViewedAt` and `viewCount` (fire-and-forget, does not slow the response).
- Rate limit 30 per minute per IP via Redis; headers `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`.
- Verify flow: 3 failed tries per token per 10 min → 429.

**Tests:** valid token → only that student's data (assert absence of other students' names in the response); unknown/revoked/unpublished → identical 404 body; brute-force rate limit; rotated token invalidates the old one; verify flow when enabled.

## BE-6.3 Publish sends results links

**Read first:** [ADR-0020](../../adr/0020-republish-texts-changed-results-only.md) (Accepted 5 Dec 2026). It replaces ADR-0010's republish SMS rule.

**Do:** implement `PublishService.afterPublishInTx` from BE-4.5 when `notifyParents` is true:
1. Choose the recipients. First publish (version 1): every enrolled student. Republish: per ADR-0020, only students whose results changed against the previous version (`changedReportCards` in `apps/api/src/modules/results/report-card-diff.ts`, reason `RESULTS` or `POSITION`) and students whose parents have never had a results text for this class and term. For each recipient: revoke any active link for (enrollment, term), create a new `ParentLink`.
2. Render the SMS from `sms.resultsTemplate` (first text for that student) or the new setting `sms.resultsUpdatedTemplate` (changed students on a republish; default `{firstName}'s {term} results have been updated: {link}`), with the placeholders `{firstName}`, `{term}`, `{link}`. Make it GSM-safe and count segments.
3. `createOutboxRows` with `dedupeKey = results:<publicationId>:<version>:<enrollmentId>`.
4. After commit, enqueue.

Skip students whose parent phone is invalid (should not exist after validation) and report them in the publish response as `smsSkipped`.

**Publish SMS preview (added 5 Dec 2026, from FE-4.4).** The tests below refer to a "publish preview" but no endpoint was defined. Add a read-only one for the publish dialog, e.g. `GET /classes/:classId/terms/:termId/publication/sms-preview` (ADMIN, SUPER_ADMIN) → `{ recipients, updated, firstTime, changedStudents: [{ enrollmentId, name, reason: 'RESULTS' | 'POSITION' }], skipped, encoding, segments, estimatedUnits, sampleMessage, warnings[] }`, with the template rendered for the longest name in the class and a sample link of the real length. On a first publish, recipients are **one per enrolled, non-withdrawn student** (each child has their own link, so two siblings mean two texts to the same phone; that is intended, unlike announcements in BE-6.4, which dedupe phones). On a republish, recipients are chosen per ADR-0020, comparing the report cards as they would be published now with the current version's snapshots. Units = segments × recipients.

**Settings:** add `sms.resultsUpdatedTemplate` (text, max 320) to `packages/shared/src/settings.ts` with the default above, editable with the other SMS settings. Audit metadata on `results.published`: `{ notifyParents, updated, positionOnly, firstTime }`.

**Endpoints:** `GET /classes/:classId/terms/:termId/publication` (BE-4.5) now includes `sms: { pending, sent, delivered, failed, undeliverable, skipped }`.

**Tests:** publishing a 30-student class creates 30 links and 30 SMS rows in the same transaction (force a failure after link creation → nothing persisted); republish with `notifyParents: true` texts only changed and never-texted students (ADR-0020): one corrected score texts that student's parent with the updated template plus the parents whose child's position moved (reason `POSITION`); a student whose only difference is the class average is not texted; with `reportCard.showPosition` off a position move texts nobody; a student added since v1 gets the ready template; republish with no changes sends nothing; a retried publish sends nothing new; links rotate only for students texted; republish with false sends nothing; template longer than 160 chars produces a warning in the publish preview.

## BE-6.4 Announcements

**Data model:** `Announcement`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/announcements/preview` | SUPER_ADMIN (Q11, 5 Dec 2026) | `{ message, audience }` → `{ gsmSafeMessage, characters, encoding, segments, recipients, estimatedUnits, replacedCharacters[] }` |
| POST | `/announcements` | SUPER_ADMIN (Q11, 5 Dec 2026) | `{ message, audience, confirmRecipients }` + `Idempotency-Key` → creates and queues |
| GET | `/announcements` | ADMIN, SUPER_ADMIN | History with status counts |
| GET | `/announcements/:id` | ADMIN, SUPER_ADMIN | Detail + SMS summary |

**Rules**
- `audience`: `{ type: "ALL" }` (all active students' parents, current session). Build ALL only. A class filter (`{ type: "CLASSES", classIds }`) waits for Haneef's decision on Q25; keep the `audience` object so it can be added without breaking the API.
- Recipients = distinct parent phones of ACTIVE students (deduplicated; a parent with three children gets one SMS).
- `confirmRecipients` must equal the current recipient count (guards against sending to a different audience than previewed) → 409 if changed.
- Message 1–640 characters (max 4 segments GSM); empty or only whitespace rejected.
- Same `Idempotency-Key` → same announcement, no new SMS. Also reject an identical message sent by anyone in the last 10 minutes → 409 `DUPLICATE_ANNOUNCEMENT` unless `allowRepeat: true`.
- Audit `announcement.sent` with recipient count and segments.

**Tests:** preview numbers (segments, units = segments × recipients); dedupe of shared parent phones; idempotent replay; recent-duplicate guard; teacher → 403 (Q11 default).

---

## Phase exit criteria

- On staging with the Fake provider: publish a class → every parent row appears in the SMS log → opening a link on a phone shows the right child only.
- With the real provider (once available): send to 3 test numbers (Haneef's own and the school contact's) including one DND number, and record the result in `docs/ops/sms.md`.
- Announcement preview matches what the provider charges for a test message.
- **M2 demo-ready** with BE-4, BE-5 and FE-4 to FE-6.
