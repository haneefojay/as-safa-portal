# Security and data protection

The portal holds children's personal data and results. This document is the checklist every phase must respect. Details: ADR-0005 (sessions), ADR-0007 (authorization), ADR-0009 (audit), ADR-0014 (parent links), ADR-0018 (files), ADR-0023 (photos on report cards).

## Non-negotiables

1. **Authorization on the server.** Every route declares `@Roles(...)` or `@Public()`. Scope rules go through `PolicyService`. The UI hiding a button is not security.
2. **Teachers act only within their assignments.** Enter scores only for an active (teacher, class, subject, session) assignment; comments only as the class teacher. Tested in the access-matrix suite.
3. **No cross-student exposure.** A student or a parent link sees one enrollment's published data. List endpoints never return other students to a student.
4. **Out-of-scope = 404.** Never confirm a resource exists to someone who cannot see it.
5. **Secrets never in logs or responses:** passwords (except the one-time generated password in its creation response), hashes, session IDs, parent tokens, `SmsLog.message` for results links. Phone numbers masked in logs.
6. **Data minimisation.** Collect only the fields in brief §5.3 and §5.4. New personal fields need Haneef's approval (and probably a change request).

## Threats and controls

| Threat | Control |
|---|---|
| Guessing 6-character passwords | Forced change at first login, min 8 chars, lockout 5/15 min per identifier, 30 failed logins/15 min per IP (ADR-0019), argon2id |
| Shared or borrowed phones | Short student idle timeout (30 min), clear logout, no "remember me" |
| Teacher who left still has access | Revoke deletes all sessions instantly (Redis), ends assignments |
| Teacher edits another subject | `assertCanEditScores` with active assignment + active term + unpublished |
| Tampering after publish | Published results locked (423), unpublish needs Admin + reason, audit before/after |
| Parent link guessing | 128-bit token, hashed at rest, rate limit, noindex, no-referrer, generic error |
| Parent link forwarded | Accepted trade-off; optional Admission Number check (Q19). With "Student photos" on, the card also shows the child's photo (ADR-0023) |
| Student photo shown after consent is withdrawn | Photos are off by default and never stored in published snapshots: removing a photo, or turning "Student photos" off, takes it off every card, published ones included, at once (ADR-0023) |
| CSRF | SameSite=Lax + required `X-Requested-With` + Origin check |
| XSS | React escaping, no `dangerouslySetInnerHTML` except sanitised news Markdown (`rehype-sanitize`) and the escaped JSON-LD block, CSP (ADR-0022) |
| Malicious uploads | Size limits, magic-byte checks, re-encode images with sharp, `.xlsx` only for imports, ExcelJS (no macros executed) |
| SQL injection | Prisma only; `$queryRaw` only with tagged templates, reviewed |
| Duplicate SMS (cost and annoyance) | Outbox + unique dedupeKey + jobId idempotency + status re-check |
| Data loss | Nightly encrypted off-server backups, tested restore |
| Server compromise | Only 80/443 open, SSH keys only, `ufw`, unattended security upgrades, Redis and Postgres not exposed |

## HTTP security headers

`Content-Security-Policy` (ADR-0022): self only. The portal, login and `/r/*` use a per-request Next.js nonce (`'strict-dynamic'`, so no injected script runs). The cached website pages use a static policy (`script-src 'self' 'unsafe-inline'`). Both set `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'` and `form-action 'self'`. Nginx sends `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (and `no-referrer` on `/r/*`), `Permissions-Policy: camera=(), microphone=(), geolocation=()` and `X-Frame-Options: DENY`, and hides upstream copies so each is sent once. Next.js sets the same for environments without Nginx.

## Nigeria Data Protection Act 2023 (NDPA) notes

Haneef is not a lawyer and neither is the agent; these are practical measures agreed in the brief, not legal advice.

- **Purpose:** data is used only to run the school's academic records and parent communication.
- **Minimisation:** only the listed fields. No gender, religion or health data unless the school asks in writing.
- **Access:** role-based, least privilege, audited.
- **Photos:** optional. They are shown on report cards (and so to anyone with the parent link) only after an Admin turns on Settings → Report card → "Student photos". The school decides whether it has parents' agreement for that (ADR-0023).
- **Export:** Admin can export all school data as Excel in a zip (`POST /exports/full` starts a background job; the zip is downloaded from `/jobs/:jobId/download` within 24 hours, and each download is audited as `export.downloaded`; BE-9.3, Settings → Data export). No passwords, sessions, parent-link tokens or SMS texts.
- **Retention:** enquiries deleted after 12 months; import staging after 24 hours; temp PDFs after 24 hours; credential sheets after first download or 1 hour.
- **Privacy notice:** a short privacy page on the website (school supplies the final text; we provide a draft marked `TODO(content)`).
- **Breach response:** see below. The agreement commits to telling the school within 72 hours.

## Breach response (summary)

1. Contain: revoke affected sessions (`redis-cli` script `infra/scripts/revoke-all-sessions.sh`), rotate secrets, block the vector.
2. Assess: what data, which students, what period (audit log + Nginx logs).
3. Notify the school's contact (Umar Abdul Azeez) in writing within 72 hours of becoming aware, with facts known so far.
4. Fix, document in `docs/ops/incidents/YYYY-MM-DD-<slug>.md`, and add a test or control that would have caught it.
