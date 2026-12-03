# ADR-0011: PDF generation with PDFKit

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §5.7, §8

## Context

Report cards and broadsheets must print cleanly on A4. Puppeteer is too heavy for the VPS. The school's template is unknown (Q7).

## Decision

- **PDFKit** in `apps/api/src/modules/report-cards/render/`. One renderer per document: `report-card.renderer.ts` (A4 portrait), `broadsheet.renderer.ts` (A4 landscape, wraps to multiple pages, repeats header row, scales font down to a minimum of 7pt then splits subject columns across pages).
- Renderers take a plain view-model (from the snapshot or computed data) and return a `Buffer` / stream. No database access inside renderers, so they are unit-testable with fixtures.
- Fonts embedded (TTF files in `apps/api/assets/fonts/`, matching the design system). Logo from settings storage.
- **Single report card:** generated synchronously in the request (target < 500 ms) and cached on disk keyed by `(publicationId, version, enrollmentId)` for published cards.
- **Whole class (bulk print):** worker job on queue `pdf` produces one merged PDF per class; the UI polls job status and downloads when ready. Files expire after 24 hours (maintenance job).
- **Phase BE-0 spike:** render one report card from fixture data in the first days to prove fonts, layout and A4 margins.
- Parent page and portal also render the report card as **HTML** (mobile first); the PDF is for printing and download.

## Consequences

- Good: light, fast, no headless browser.
- Bad: layout code is manual; changing to the school's template costs time. Keep renderer code tidy and layout constants at the top of each file.

## Alternatives considered

- **@react-pdf/renderer:** nicer authoring, but heavier and slower on big broadsheets; acceptable fallback if PDFKit layout gets painful.
- **Puppeteer:** excluded by the brief.
