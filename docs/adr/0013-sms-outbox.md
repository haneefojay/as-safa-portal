# ADR-0013: SMS outbox, queue and provider adapter

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §5.8, §5.10, §5.11, §8; Q12

## Context

Publishing results and announcements send bulk SMS. Parents must never get duplicates, failures must be visible, and the provider is not yet chosen. SMS costs the school money per unit.

## Decision

**Outbox pattern**
- `SmsLog(id, kind RESULTS_LINK | ANNOUNCEMENT, sourceId, dedupeKey unique, phone, message, segments, status, attempts, providerMessageId?, lastError?, queuedAt?, sentAt?, deliveredAt?, failedAt?, createdAt)`.
- Status flow: `PENDING → QUEUED → SENT → DELIVERED`, or `→ FAILED` (retryable exhausted) or `UNDELIVERABLE` (invalid number, permanent provider error).
- Rows are written in the **same transaction** as the business action (publish or announcement). After commit, `JobQueue.enqueueSms(ids)` adds one BullMQ job per row with `jobId = smsLog.id` (BullMQ ignores a duplicate jobId, which is our idempotency key).
- `dedupeKey`:
  - results link: `results:<publicationId>:<version>:<enrollmentId>` (one per student; siblings with the same parent phone each get their own link).
  - announcement: `announcement:<announcementId>:<phone>` (a parent with three children gets one announcement).
- **Recovery job** (repeatable every 5 minutes, queue `maintenance`): re-enqueues rows stuck in `PENDING` for > 2 minutes or `QUEUED` for > 15 minutes.
- **Worker:** concurrency 1, BullMQ rate limiter set from env `SMS_RATE_PER_SECOND` (default 5). Retries: 5 attempts, exponential backoff starting 30 s. Before calling the provider, the processor re-reads the row and skips it unless it is `PENDING`/`QUEUED` (protects against double sends after a crash).
- **Provider adapter:** interface `SmsProvider { send(to, message, ref): Promise<SendResult>; parseDeliveryReport?(req): DeliveryReport[]; getBalance?(): Promise<Balance> }` in `src/modules/sms/providers/`. Implementations: `FakeSmsProvider` (dev/test; writes to the log and to an in-memory inbox the tests read), and the real Nigerian provider once chosen (Q12). Selected by env `SMS_PROVIDER`.
- Delivery reports: provider webhook at `POST /api/v1/public/sms/delivery/:provider` verified by a shared secret in the URL path or header; or a polling job if the provider has no webhook.

**Message rules**
- Sender ID from env `SMS_SENDER_ID` (max 11 characters, approved by the provider).
- Segment counting in `packages/shared/src/sms.ts`: GSM-7 (160 / 153 per part) vs UCS-2 (70 / 67). Replace smart quotes and other non-GSM characters before counting and sending, so one curly apostrophe does not double the cost.
- Results link template (target ≤ 160 characters): `As-Safa: {firstName}'s {term} results are ready: https://{domain}/r/{token}`. Template in settings, previewed with real length.
- Announcements: the UI shows characters, segments, recipients and estimated units before sending; requires typing "SEND" or ticking a confirmation; idempotency key from the client.

## Consequences

- Good: no lost or duplicated SMS even if Redis or the worker restarts; the provider can be swapped by adding one class.
- Bad: delivery reports vary by provider; the "DELIVERED" status may never arrive for some routes. The UI shows "Sent" as success and "Delivered" as a bonus.
