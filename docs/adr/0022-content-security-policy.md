# ADR-0022: Content-Security-Policy for the web app

- **Status:** Proposed (BE-9.4, 15 Dec 2026). Built and tested in the BE-9.4 PR; accepting that PR accepts this ADR.
- **Date:** 2026-12-15
- **Deciders:** Haneef
- **Related:** `docs/security/security-and-data-protection.md` (headers, XSS), ADR-0014 (parent links), ADR-0015 (deployment, Nginx), ADR-0016 (frontend stack)

## Context

The security doc promised a CSP "self only; no inline scripts except Next.js nonce", but the BE-9.4 review found that none was sent. Nginx set the other headers; helmet sets a CSP only on API (JSON) responses.

Constraints:
- **A per-request nonce needs a per-request render.** Next.js adds the nonce to its scripts only when the page renders on a request. The portal, login, change-password and parent pages already render per request (cookies, tokens, search params). The public website pages are cached for 5 minutes (ISR, `revalidate = 300`) so they stay fast on slow data. A nonce there would turn the cache off for every visitor.
- **Everything the app loads comes from its own origin.** next/font self-hosts the fonts, images and files come from `/api`, and there are no third-party scripts, analytics or frames. The only off-site link is WhatsApp, which is a link, not a load.
- **Next.js renders inline bootstrap scripts.** Without a nonce, they need `'unsafe-inline'`.
- **No new dependencies.**

## Decision

1. **Portal, login, change password and the parent page (`/r/`)** get a strict nonce policy from `apps/web/src/proxy.ts`, with a fresh 128-bit nonce per request:
   `script-src 'nonce-…' 'strict-dynamic'`. Injected markup cannot run script there; inline handlers and injected `<script>` tags are refused.
2. **Public website pages** get a static policy from `next.config.ts`:
   `script-src 'self' 'unsafe-inline'`. Pages from other sites still cannot load script, frame the site, change `<base>` or send forms elsewhere. The remaining risk is markup injected into a website page. The only author-controlled HTML there is news Markdown, which Admins write and `rehype-sanitize` cleans. The website holds no personal data or session-bound actions; the portal is a separate, strict-policy area, and the session cookie is `HttpOnly`.
3. **Both policies** also set:
   - `default-src 'self'`
   - `style-src 'self' 'unsafe-inline'` (React style attributes and the font CSS)
   - `img-src 'self' data: blob:` (`blob:` for previews before upload)
   - `font-src 'self'`
   - `connect-src 'self'`
   - `object-src 'none'`
   - `base-uri 'self'`
   - `form-action 'self'`
   - `frame-ancestors 'none'`

   `next dev` adds `'unsafe-eval'` and `ws:` for fast refresh, and only there.
4. **One source per header.** Nginx sends HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Permissions-Policy` and `Referrer-Policy`, and hides upstream copies of them (`infra/nginx/snippets/proxy.conf`). Before this, helmet's `X-Frame-Options: SAMEORIGIN` and Nginx's `DENY` were both sent, which browsers treat as a conflict. Next.js sets the same headers too, so they also hold where there is no Nginx (CI, local). The CSP comes from Next.js for pages and from helmet for the API.

The single source of the policy is `apps/web/src/lib/csp.ts`. Its route list (`NONCE_ROUTES`) must match the proxy matcher and the `next.config.ts` exclusion. Unit tests cover the policy, and `e2e/security-headers.spec.ts` checks the headers and that no violation is reported while logging in and using the portal.

## Consequences

- Any future third-party script, frame, font or API (maps, analytics, a payment widget) needs this ADR revisited and the policy widened on purpose. Nothing like that is in scope (brief §9).
- The website pages keep their 5-minute cache. Their policy is weaker than the portal's, as decided in point 2.
- Pages under the nonce routes must render per request. They already do. If one is ever made static, its scripts lose the nonce and the page stops working, so the Playwright spec would fail.

## Alternatives considered

- **Nonce on every page:** makes every website visit a server render, losing ISR on slow connections and a small VPS. Rejected.
- **Hashes of the inline scripts:** Next.js's inline scripts change with every build and page, so this is not practical without extra tooling.
- **No CSP, relying on React escaping:** that is what the review found, and it doesn't meet the security doc.
- **Report-only first:** with no report collector in scope, violations would go unseen. The Playwright spec checks for violations in CI instead.
