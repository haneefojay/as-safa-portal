# BE-8: Website content (news and enquiries)

- **Goal:** staff publish news without a developer; visitors send admission enquiries that Admins can read.
- **Target:** 20–22 Dec 2026. Can be pulled earlier only if BE-4 to BE-6 are done.
- **Depends on:** BE-1 (Admin auth), BE-0 file storage.
- **Read first:** ADR-0018, `docs/security/security-and-data-protection.md` (XSS, retention).
- **Open questions:** Q20 (same Admin login, default yes).
- **Pairs with:** FE-8.
- **Out of scope reminder:** no online applications, no entrance exam system, no payment (brief §9). Enquiry form only.
- **Notes from the build (13 Dec 2026, Haneef's decisions in the planning session):**
  - The website has no CMS or login of its own. Admins and the Super Admin write news in the portal; the website reads `GET /public/news`. SMS announcements (BE-6.4) stay separate from news: they are private texts to parents, while news is public. There is no "also post as news".
  - The enquiry form keeps the optional `email` field. It is shown to Admins only and never used to send anything (there are no email flows).
  - Approved web dependencies for FE-8: `react-markdown`, `rehype-sanitize`, `remark-gfm` (pinned).
  - Revalidation contract for FE-8: `POST {WEB_INTERNAL_URL}/api/revalidate`, header `x-revalidate-secret: {REVALIDATE_SECRET}`, body `{ paths: string[] }` (`revalidateRequestSchema` in `@asafa/shared`). The API sends `/`, `/news`, `/news/<slug>` and `/sitemap.xml` (Home shows the latest posts), after commit, on publish, on unpublish and on an edit to a published post. It is best effort: a failure is logged and the Admin's action still succeeds.
  - Slugs follow the title until the first publish, then stay fixed so shared links keep working. Publish and unpublish are idempotent. Images are not deleted with a post, because another post may embed the same image.
  - The image route is `GET /public/files/news/:name` (UUID `.webp` names), the same shape as the existing logo route. Field name `image`.
  - Enquiries: `classOfInterest` is a class level (`EARLY_YEARS`, `PRIMARY`, `JSS`, `SSS`), not a class name. Bots that fill the honeypot are counted against the rate limit too. The public reply is always `{ received: true }`. The Admin dashboard count is `GET /enquiries?status=NEW&pageSize=1` → `total`.
  - Audit actions added: `news.created`, `news.updated`, `news.published`, `news.unpublished`, `news.deleted`, `enquiry.statusChanged`. New error code: `NEWS_IS_PUBLISHED` (409 on deleting a published post).

---

## BE-8.1 News

**Data model:** `NewsPost`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/news` | ADMIN, SUPER_ADMIN | All posts incl. drafts |
| POST | `/news` | ADMIN, SUPER_ADMIN | `{ title, excerpt, body (Markdown), coverImageKey? }` → DRAFT; slug from title, unique (`-2` suffix) |
| PATCH | `/news/:id` | ADMIN, SUPER_ADMIN | Edit |
| POST | `/news/:id/publish` / `/news/:id/unpublish` | ADMIN, SUPER_ADMIN | |
| DELETE | `/news/:id` | ADMIN, SUPER_ADMIN | Delete draft only; published must be unpublished first |
| POST | `/news/images` | ADMIN, SUPER_ADMIN | Upload image (JPEG/PNG/WebP ≤ 5 MB, re-encoded to WebP 1600 px max) → `{ key, url }` |
| GET | `/public/news?page=` | Public | Published posts, newest first |
| GET | `/public/news/:slug` | Public | One published post |
| GET | `/public/files/:key` | Public | Public images (long cache) |

**Rules:** Markdown rendered on the web side with `rehype-sanitize`; the API stores raw Markdown. Publishing triggers Next.js on-demand revalidation (`POST {WEB_INTERNAL_URL}/api/revalidate` with a secret) for `/news` and `/news/[slug]`.

**Tests:** drafts not visible publicly; slug uniqueness; image validation.

## BE-8.2 Enquiries

**Data model:** `Enquiry`.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/public/enquiries` | Public | `{ parentName, phone, email?, childName?, classOfInterest?, message, website (honeypot) }` |
| GET | `/enquiries` | ADMIN, SUPER_ADMIN | List, filter by status |
| PATCH | `/enquiries/:id` | ADMIN, SUPER_ADMIN | `{ status }` |

**Rules:** rate limit 5 per IP per hour; honeypot field must be empty (silently accept and drop otherwise); phone normalised; message ≤ 1,000 chars. No SMS or email notification to the school (would be new scope); the Admin dashboard shows a "new enquiries" count. Maintenance job deletes enquiries older than 12 months.

**Tests:** rate limit; honeypot; retention job.
