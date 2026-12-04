# FE-3: Bulk import

- **Goal:** an Admin uploads the school's spreadsheet, understands every problem, fixes and re-uploads, commits, and downloads the credential sheet once.
- **Target:** 7–8 Dec 2026. Part of **M1**.
- **Backend:** BE-3.
- **Read first:** ADR-0012.

---

## FE-3.1 Import wizard

**Routes:** `/admin/imports` (history + start), `/admin/imports/new?type=students|teachers`, `/admin/imports/[id]`.

**Build** (three steps with a step indicator):
1. **Upload:** download template buttons; drop zone + file picker (`.xlsx` only, 5 MB); upload progress; parse errors (wrong type, too big, no header row) shown clearly.
2. **Review:** summary cards (to create, to update, invalid, duplicates) as filter chips; table of rows with row number, key fields and errors (each error names the column, e.g. "Parent phone: not a valid Nigerian mobile number"); "Download rows with errors" (`errors.xlsx`); mode choice (create only / create and update) with plain explanation; "Import N valid rows" button (disabled if 0).
3. **Done:** counts; **credentials panel**: "Download login details (one time only)" → zip; strong warning that it can be downloaded once within 1 hour; after download, panel shows "Downloaded at 10:42 by you". If the download fails mid-way, explain that a password reset per student is the fallback.

**States:** expired batch; already committed; network failure during commit (idempotency key reused on retry, so retry is safe; say so).

**Tests:** Playwright flow 5 (upload fixture with errors → download rows with errors → import the valid rows → download login details once; a second attempt shows "already downloaded" → fix the rows with errors → upload them → import). The valid rows are imported first because `errors.xlsx` holds only the invalid rows (Haneef, 4 Dec 2026).

**Done when:** an Admin who has never seen the screen can import the fixture with errors without help (hallway test with anyone available).
