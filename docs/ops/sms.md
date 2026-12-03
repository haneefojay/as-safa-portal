# SMS operations

Status: **stub**, completed in BE-6. Decision record: ADR-0013.

## Provider

TODO(Q12): provider name, account owner (the school), sender ID, DND route, rate limit, delivery report method, how to top up credit.

## Test sends

| Date | Number type (normal / DND / network) | Result | Delivery report received |
|---|---|---|---|
| | | | |

## When parents say they did not get the SMS

1. Admin → SMS log → filter by the student's publication; check the status.
2. `FAILED`: use Retry. `UNDELIVERABLE`: check the parent phone number on the student profile, correct it, then "Resend results link" on the student.
3. `SENT` but not received: network delay or DND; resend once; delivery cannot be guaranteed (agreement).
4. Low credit: top up the provider account (school's responsibility, brief §12).
