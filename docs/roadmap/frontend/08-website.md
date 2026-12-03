# FE-8: Marketing website and news admin

- **Goal:** a fast, polished, mobile-first school website in navy and gold, with news managed by Admins and an admissions enquiry form.
- **Target:** 19–24 Dec 2026. Page layouts can be built earlier with placeholder content if FE-4 to FE-6 are on track; never at their expense.
- **Backend:** BE-8.
- **Read first:** design system (website section), `frontend-design` skill, brief §10.
- **Out of scope reminder:** no online applications, entrance exams or payments. Content writing and photography are the school's (brief §9); use `TODO(content)` placeholders.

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
