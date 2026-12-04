# ADR-0019: Login IP limit counts failed attempts only

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** Haneef
- **Related:** brief §5.1, §7; amends the per-IP rule in ADR-0005

## Context

ADR-0005 limits logins to 30 attempts per IP address per 15 minutes. A school usually reaches the internet through one IP address. A class of 40 students logging in together on the school network would be refused from the 31st login, even with correct passwords. The per-IP limit exists to slow down password guessing across many accounts, and guessing produces failures, not successes.

## Decision

- The per-IP counter counts **failed** logins only: 30 failures from one IP in 15 minutes blocks further logins from that IP for the rest of the window (429 `RATE_LIMITED`). Successful logins never count.
- While the IP is blocked, every login from it is refused, including correct ones, so the limit cannot be used to test passwords.
- Implemented in `LoginThrottleService` (`isIpBlocked`, `registerFailure`), Redis key `login-ip-fail:<ip>`, constant `MAX_FAILURES_PER_IP = 30`.
- Everything else in ADR-0005 is unchanged, including the per-Login-ID lockout (5 failures in 15 minutes locks that ID for 15 minutes).

## Consequences

- Good: a whole class, or the whole school on parents' evening, can log in from one network.
- Bad: 30 mistyped passwords on one network in 15 minutes still block that network for the rest of the window. First logins with generated 6-character passwords cause typos; if this happens in practice, raise `MAX_FAILURES_PER_IP` (a one-line change) rather than remove the limit.
- Follow-up: none.

## Alternatives considered

- **Raise the all-attempts limit to 300:** still blocks a large group of correct logins at some point, and allows ten times more guesses per window.
- **No IP limit:** leaves password spraying across many accounts limited only by the per-ID lockout.
