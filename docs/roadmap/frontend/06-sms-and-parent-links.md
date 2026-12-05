# FE-6: Parent results page, SMS log and announcements

- **Goal:** parents open the SMS link on any phone and see their child's results quickly; Admins see SMS status and send announcements with a clear cost preview.
- **Target:** 14–17 Dec 2026. Part of **M2**.
- **Backend:** BE-6.
- **Read first:** ADR-0013, ADR-0014, ADR-0016 (performance rules for `/r/[token]`).
- **Carried over from BE-6 (5 Dec 2026):** the Fake provider's inbox lives in the worker's memory, so the Playwright tests below cannot read it directly. See the last note in the BE-6 phase file header (`FAKE_SMS_OUTBOX_FILE` proposal; new env, ask Haneef). Resolved: Haneef approved it on 5 Dec 2026; see the BE-6 phase file's "Added in FE-6" note.
- **Notes from the build (5 Dec 2026):**
  - API additions made in this phase (Haneef approved): the publication response has `id`; SMS log rows have `enrollmentId`, `classId` and `termId` (results texts only); `FAKE_SMS_OUTBOX_FILE` (refused in production). CI starts the worker for Playwright, with `SMS_RATE_PER_SECOND=100` because the Fake provider needs no pacing.
  - FE-6.1 forwards the parent's IP (last `X-Forwarded-For` entry) to the API, so the 30-a-minute limit is per parent, not per web server. The Admission Number check (Q19) is a plain form posting to a route handler (`/r/[token]/verify`), not a server action: with `Referrer-Policy: no-referrer` the browser sends `Origin: null`, which Next rejects for server actions.
  - **Page weight (ADR-0016 says under 100 KB excluding the logo):** the page measures 208 KB in total, of which 157.5 KB is Next's App Router runtime JavaScript, loaded on every page whatever the page does. With JavaScript off it is 50.8 KB and fully usable (results, PDF link, Admission Number form). Lighthouse mobile on a local production build: Performance 95, Accessibility 100, Best practices 96, SEO 60 (expected, because the page is noindex); LCP 2.4 s, TBT 170 ms, CLS 0. Haneef chose to keep the page as built (5 Dec 2026). **Proposed ADR-0016 wording** (not applied; ADR-0016 is Accepted): "page weight under 100 KB excluding the logo *and the framework runtime scripts, which load async and are not needed to read the results*". Staging (BE-9.1) is not up yet, so the score is from a local build, not staging.
  - Added beyond the sub-phase text, because other documents already promise them: "Resend results link" on the Admin report card page (`docs/ops/sms.md`), and the Admission Number switch in Settings → SMS (Q19). The class review page also has a "Parent texts" card with counts, the texts needing attention and "Retry failed".
  - Known API caveat, not changed here: retrying a FAILED results text sends the message as it was written, so if the link was rotated since (a resend), the retried text carries the old, dead link. The ops answer is to resend rather than retry once a link has been replaced.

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

## FE-6.1b Publish dialog SMS (carried over from FE-4.4, 5 Dec 2026)

The FE-4.4 publish dialogs (`src/app/(portal)/admin/results/publish-dialogs.tsx`) already send `notifyParents` and show "N texts, one to each student's parent", using the student count. When BE-6.3 is built:
- Fetch BE-6.3's publish SMS preview when the dialog opens and show recipients, skipped students and estimated units (replace the `TODO(FE-6)` there); warn when the message is more than one segment.
- Republish (ADR-0020): "Text parents" becomes **ticked by default when there is at least one recipient** (today it is unticked, per the old ADR-0010 rule). Show the count grouped by reason and list the students, e.g. "7 texts, about 7 units: 3 students' scores or comments changed; 4 students' positions changed because of that." With no recipients, disable the box: "No student's results changed, so no texts will be sent." One checkbox only.
- SMS settings: add an editor for `sms.resultsUpdatedTemplate` next to `sms.resultsTemplate`, with the live length preview.
- Set `RESULTS_SMS_LIVE` to true in `src/config/features.ts` (then remove the flag), and show the `sms` summary on the published notice (the API returns `null` until BE-6.3).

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
