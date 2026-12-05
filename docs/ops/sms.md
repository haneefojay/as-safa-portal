# SMS operations

Status: built in BE-6 with the Fake provider. The real provider waits for Q12. Decision records: ADR-0013 (outbox), ADR-0014 (parent links), ADR-0020 (who a republish texts).

## Provider

TODO(Q12): provider name, account owner (the school), sender ID, DND route, rate limit, delivery report method, how to top up credit.

Until then `SMS_PROVIDER=fake`. The Fake provider keeps messages in the worker's memory and logs one masked line per message, never the text. A real adapter implements `SmsProvider` (`apps/api/src/modules/sms/providers/sms-provider.ts`) and is picked in `createSmsProvider` (`sms-core.module.ts`).

## Configuration

| Env | Purpose |
|---|---|
| `SMS_PROVIDER` | `fake` until Q12 |
| `SMS_SENDER_ID` | Sender name shown on the parent's phone |
| `SMS_RATE_PER_SECOND` | Worker limit on sends per second |
| `SMS_WEBHOOK_SECRET` | Secret part of the delivery report URL |
| `FAKE_SMS_OUTBOX_FILE` | Optional, Fake provider only, refused in production. The worker appends each text it sends to this file, one JSON line `{to, message, ref, at}`, so the Playwright flows can open parent links (FE-6). The file holds parent tokens: never set it on a server |
| `APP_ORIGIN` | Origin of the links in results texts (`<APP_ORIGIN>/r/<token>`) |

The provider's delivery report URL is `https://<api host>/api/v1/public/sms/delivery/<provider>/<SMS_WEBHOOK_SECRET>`. A wrong secret or unknown provider gets 404. Request logs mask the secret.

School settings (Admin → Settings): `sms.resultsTemplate` (first results text) and `sms.resultsUpdatedTemplate` (after a correction). Placeholders: `{firstName}`, `{term}`, `{link}`. Texts are made GSM-safe: curly quotes, dashes and the like are replaced. The publish dialog warns when a template makes a text longer than one SMS unit.

## How a text is sent

1. Publish, resend or announcement writes one `SmsLog` row per text (`PENDING`) in the same transaction as the action. Each row has a `dedupeKey`, so the same text is never written twice.
2. After commit the rows are queued (`QUEUED`) as one job each, with the row id as the job id.
3. The worker sends one at a time, within `SMS_RATE_PER_SECOND`: `SENT` on success, `UNDELIVERABLE` on a permanent error (bad number). A temporary error is retried up to 5 attempts in all, with backoff from 30 s, and then becomes `FAILED`.
4. Delivery reports move `SENT` to `DELIVERED` or `UNDELIVERABLE`.
5. Every 5 minutes `sms.recover` re-queues rows left `PENDING` for over 2 minutes or `QUEUED` for over 15 minutes (for example after a Redis restart). The worker re-reads each row before sending, so recovery never sends a text twice.

Who a publish texts: everyone on the first publish. On a republish, only students whose own results or visible position changed (the "updated" text), plus students never texted for that class and term (the "ready" text). Publishing without "notify parents" texts nobody.

## Test sends

| Date | Number type (normal / DND / network) | Result | Delivery report received |
|---|---|---|---|
| | | | |

## When parents say they did not get the SMS

1. Admin → SMS log → filter by the student's publication; check the status.
2. `FAILED`: use Retry (or "Retry failed" for the whole publish or announcement). `UNDELIVERABLE` cannot be retried: check the parent phone number on the student profile, correct it, then "Resend results link" on the student. Resend makes a new link; the old one stops working.
3. `SENT` but not received: network delay or DND; resend once; delivery cannot be guaranteed (agreement).
4. Low credit: top up the provider account (school's responsibility, brief §12).
5. A student with no valid parent phone is skipped at publish. The publish dialog lists them, and the publication shows the count.

## Announcements

Only the Super Admin sends announcements (Q11); Admins see the history and the SMS log, and cannot retry announcement texts. Admin → Announcements → New announcement: the preview shows the text as it will be sent, the SMS units per text, the number of parents (one text per phone, even with several children) and the total units. Sending is refused if the number of parents changed since the preview, or if the same text went out in the last 10 minutes (confirm to send it again).
