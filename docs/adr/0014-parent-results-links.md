# ADR-0014: Parent results links

- **Status:** Proposed (working default)
- **Date:** 2026-12-02
- **Deciders:** Haneef (Q19 open)
- **Related:** brief §5.8, §7. The republish rotation rule is proposed to be narrowed by [ADR-0020](0020-republish-texts-changed-results-only.md) (Proposed; status unchanged until Haneef approves)

## Context

Parents have no accounts. A link in an SMS opens their ward's published results without login. The link must be short (SMS cost), unguessable, and must never show another student.

## Decision

- URL: `https://{domain}/r/{token}`. The short path keeps the SMS under 160 characters.
- Token: 16 random bytes encoded base62 (22 characters, ~128 bits). Generated with `crypto.randomBytes`.
- Stored as `ParentLink(id, enrollmentId, termId, tokenHash sha256 unique, createdAt, revokedAt?, lastViewedAt?, viewCount)`. The plain token exists only in the SMS text (`SmsLog.message`). `SmsLog.message` is therefore sensitive: never expose it in list endpoints; mask the token in the Admin SMS log view.
- One active link per (enrollment, term). Republishing with "notify parents again" rotates the token (old one revoked). Admin can rotate a single student's link and resend (e.g. wrong phone number fixed).
- `GET /api/v1/public/results/:token` returns only the published snapshot for that enrollment and term: student name, class, term, subjects with scores, comments, grade summary. No phone number, address, date of birth, Student ID or other students' data. Position is included only if the setting is on.
- If the publication is unpublished or the token is unknown or revoked: the same generic "This link is not valid or results are not available" page (no difference between cases).
- Protections: rate limit 30 requests per IP per minute on `/r/*` and the API route; `Cache-Control: private, no-store`; `X-Robots-Tag: noindex, nofollow`; `Referrer-Policy: no-referrer` (so the token does not leak to other sites); no third-party scripts on the page.
- **Second check (Q19):** off by default. When the setting `parentLink.requireAdmissionNumber` is on, the page asks for the Admission Number before showing results (3 tries per 10 minutes per token).
- Previous terms: the page shows only the term in the link. (A parent history view would be a parent portal, which is out of scope.)

## Consequences

- Good: very short links, nothing guessable, no account needed.
- Bad: anyone who receives the SMS (forwarded) can view the results; that is the accepted trade-off of the brief's no-login design, mitigated by the optional second check.
