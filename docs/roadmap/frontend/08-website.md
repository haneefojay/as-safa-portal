# FE-8: Marketing website and news admin

- **Goal:** a fast, polished, mobile-first school website in navy and gold, with news managed by Admins and an admissions enquiry form.
- **Target:** 19–24 Dec 2026. Page layouts can be built earlier with placeholder content if FE-4 to FE-6 are on track; never at their expense.
- **Backend:** BE-8.
- **Read first:** design system (website section), `frontend-design` skill, brief §10.
- **Out of scope reminder:** no online applications, entrance exams or payments. Content writing and photography are the school's (brief §9); use `TODO(content)` placeholders.
- **Build notes (14 Dec 2026):**
  - Palette: the school's navy, gold and cream from its flyer, scoped to the website (`site-theme.css`, `[data-theme='site']`); the portal keeps its blue (Q27). "Enquire" is the gold button.
  - Markdown: `react-markdown` 10.1.0, `remark-gfm` 4.0.1 and `rehype-sanitize` 6.0.0, pinned (Haneef, 13 Dec 2026). Rendered on the server for the website; raw HTML is never rendered; images only from `/api/v1/public/files/news/`; links only to site paths, http(s), mailto and tel.
  - Revalidation: the API sends `/`, `/news`, `/news/<slug>` and `/sitemap.xml` to `POST /api/revalidate` (secret header, constant-time check). Site pages are static with a 5-minute timer as the fallback.
  - The website's public URL is `APP_ORIGIN` (the same variable as the API). Website pages are pre-rendered by `next build`, so the build needs `API_INTERNAL_URL` and `APP_ORIGIN` (not the secrets); if the API is not reachable during the build, pages build with the built-in details and fill in on the first revalidation.
  - Contact: the map is a link to Google Maps (a static map image needs an API key). The Admin dashboard shows "New enquiries from the website" when there are some.
  - Content: `apps/web/src/content/site.ts` (Q16).

---

## FE-8.1 Site shell and pages

**Routes:** `/` Home, `/about`, `/academics` (Early Years, Primary, JSS, SS overview), `/admissions`, `/news`, `/news/[slug]`, `/contact`, `/privacy`, plus a "Portal login" link in the header.

**Build**
- Header: crest, school name, nav, "Enquire" accent button; mobile menu as a sheet.
- Home: hero with a real school photograph (placeholder until supplied), motto "A Journey to Excellence", tagline "From Nursery to S.S.S.", a short intro, the four values (Knowledge, Faith, Character, Excellence) presented with restraint (not four identical icon cards; e.g. a typographic list with short lines), school sections (Early Years → SS) as a simple journey line, latest 3 news posts, location and contact.
- About: story, mission, values, leadership placeholder.
- Admissions: process steps as information only, documents required, contact, enquiry form.
- Contact: address (Agbara-Igbesa, Ogun State), phone, map as a static image link to Google Maps (no heavy embed by default), office hours.
- Privacy: draft privacy notice marked `TODO(content)` for the school to approve.
- SEO: metadata per page, Open Graph image with crest, `sitemap.xml`, `robots.txt` (disallow `/r/`, `/admin`, `/teacher`, `/student`), JSON-LD `School` on Home.
- Static generation with ISR for news pages; revalidation endpoint `/api/revalidate` (secret) called by the API on publish.

## FE-8.2 Enquiry form

**Build:** fields per BE-8.2, honeypot hidden from users and screen readers, PhoneInput, success state ("Thank you. The school will contact you."), rate-limit error message.

## FE-8.3 News admin

**Routes:** `/admin/news`, `/admin/news/new`, `/admin/news/[id]`, `/admin/enquiries`.

**Build:** list with status; editor with title, excerpt, cover image upload, Markdown body with a simple toolbar (bold, italic, heading, list, link, image) and live preview; publish/unpublish; enquiries list with status changes and `tel:` links.

---

## Phase exit criteria

- Lighthouse mobile on Home: Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95 (staging).
- Every page checked at 360, 768 and 1280 px; real content swapped in as it arrives.
