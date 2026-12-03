# FE-6: Parent results page, SMS log and announcements

- **Goal:** parents open the SMS link on any phone and see their child's results quickly; Admins see SMS status and send announcements with a clear cost preview.
- **Target:** 14–17 Dec 2026. Part of **M2**.
- **Backend:** BE-6.
- **Read first:** ADR-0013, ADR-0014, ADR-0016 (performance rules for `/r/[token]`).

---

## FE-6.1 Parent results page

**Routes:** `/r/[token]` (public, server-rendered).

**Build**
- Server component calls `GET /public/results/:token` through `apiServer`; renders `ReportCard` (compact variant) with a slim header (crest + school name) and a "Download PDF" link.
- No client JavaScript required to read results. Total page weight < 100 KB excluding logo; logo served as an optimised small WebP/PNG.
- Response headers: `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, `Cache-Control: private, no-store`. No analytics or third-party scripts.
- Invalid/unpublished: one generic page: "This link is not valid or the results are not available. Please contact the school." with the school phone number from settings.
- Optional Admission Number check (when enabled): a small form posting to `/public/results/:token/verify`, then reload.
- Works on old Android browsers: test in Chrome on a low-end device profile and Opera Mini if available.

**Tests:** Playwright flow 3 end: open the link from the SMS log (Fake provider inbox), see the right student; invalid token page; Lighthouse mobile performance ≥ 90 on staging (record score in PR).

## FE-6.2 SMS log

**Routes:** `/admin/sms` (all), and an SMS panel on the class publication view (FE-4.4).

**Build:** table (time, kind, masked phone, status badge, attempts, last error in plain language); filters; "Retry failed" for a publication or announcement; per-row retry; provider balance shown at the top if available. Explain statuses in a small legend (Sent = handed to the network; Delivered = confirmed by the phone network, not always available).

## FE-6.3 Announcements

**Routes:** `/admin/announcements` (history), `/admin/announcements/new`.

**Build**
- Composer: textarea with live `SmsCostPreview` (characters, encoding, segments, recipients, estimated units), warning chips when characters were replaced to stay GSM-safe ("Curly quotes were replaced"), suggestion to shorten when over 1 segment.
- Send flow: "Review" → ConfirmDialog showing the exact message, recipients and units, with a checkbox "I understand this will send N SMS and uses the school's credit" → send with idempotency key. After send: progress (pending → sent counts) and a link to its SMS log.
- History: message, date, sender, recipients, status counts.

**Tests:** Vitest for `SmsCostPreview` (matches shared `countSegments`); Playwright: send announcement → appears in history with counts (Fake provider).

---

## Phase exit criteria

- **M2 demo (18 Dec) script runs end to end on staging:** teacher enters scores → class teacher comments → Admin reviews and publishes → parent opens SMS link on a phone → student downloads PDF → Admin opens broadsheet and exports → Admin sends an announcement.
