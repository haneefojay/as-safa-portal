# Design system

Status: **v0.4. Design round approved by Haneef on 4 Dec 2026; the palette and logo stay provisional (Q27, Q16).** Built from the brief (shield logo, mobile first) and, from v0.4, from Haneef's reference screenshots of a school platform (4 Dec 2026, not stored in the repo): light grey canvas with white cards, soft blue, one modern sans-serif (Geist), tall rounded fields, buttons with a darker bottom edge, short brand bar above page titles, segmented tabs, small-capitals card labels, number tiles, banners that link to the fix, and a centred login. Taken as patterns only; their features beyond our scope are not. **Palette:** the brief says navy and gold; Haneef asked for a provisional blue with no accent colour until the school confirms (open question Q27; `#2E73B8` from v0.4). Tokens are named by role (`brand`, `ink`, `line`), so the real palette is a change to `tokens.css` only. **The public website has its own palette from the school's flyer (navy, gold, cream; Haneef, 13 Dec 2026), scoped to the website pages (see Website); the portal keeps the blue.** Two revision rounds per module are included in the contract (brief §12), so get the foundation right in FE-0.

## Principles

1. **Calm and trustworthy.** This is a school's official record. Restraint over decoration. One brand colour (blue) on white; no second accent in the portal (the public website uses the school's navy with a gold accent, see Website). Red, green and amber appear only as status.
2. **Built for phones on slow networks.** Every screen works at 360 px wide first, then scales up. Light pages, few requests, skeletons instead of spinners.
3. **Data is the interface.** Teachers and Admins spend their time in tables and forms. Make those excellent: aligned numbers, clear states, keyboard-friendly, fast.
4. **Obvious next step.** Each screen has one primary action. Destructive and costly actions (publish, send SMS, revoke) are clearly different and confirmed.
5. **Plain language.** Short sentences, school vocabulary (session, term, class, subject, report card, broadsheet). No jargon, no exclamation marks.

## Anti-"AI slop" rules

Do not ship:
- Purple/indigo gradients, glassmorphism, neon glows, random blobs, emoji in UI.
- Default shadcn look unchanged (grey-on-white with `slate` and 8 px radius everywhere).
- Inter/Roboto/Arial as the brand typeface.
- Cream backgrounds with a serif display and a clay accent; all-caps eyebrow labels above headings; `→` appended to buttons; middle-dot meta strings everywhere. (These are listed in the `frontend-design` skill as tells of generated design.) There is no serif anywhere since v0.4: Geist is used for the portal, the website and the report card, including its title (see Typography).
- Centered-everything hero sections with three identical feature cards.
- Dashboard "stat cards" that show numbers nobody acts on.
- Lorem ipsum. Use realistic Nigerian names, classes and subjects in placeholders and seeds (e.g. "Aisha Bello, JSS2 A, Basic Science").
- Generic stock icons for every list item.

## Tokens

Defined as CSS variables in `apps/web/src/styles/tokens.css` and mapped into Tailwind's theme. Never use raw hex values in components.

### Colour

Provisional palette (Q27). Values live only in `tokens.css`.

| Token | Value | Use |
|---|---|---|
| `--brand-50` | `#EEF5FC` | Selected rows, active nav fill, subtle notices |
| `--brand-100` | `#DCEAF8` | Hover fills, selection, avatar |
| `--brand-200` | `#B9D5F0` | Borders of brand notices and badges |
| `--brand-500` | `#4A90D9` | Icons next to titles, crest detail, hover borders. **Never text** |
| `--brand-600` | `#2E73B8` | **The brand colour.** Primary buttons (white text 4.9:1), links, focus ring, page-title bar, active nav indicator |
| `--brand-700` | `#255F99` | Primary button hover; text on `--brand-50` (active nav, active tab) |
| `--brand-800` | `#1D4E7E` | Primary button pressed; text on `--brand-50`/`--brand-100` (menu highlight, badges, avatar) |
| `--brand-900` | `#163C61` | Dark brand surfaces |
| `--ink-900` | `#0F1B2D` | Body text, portal headings |
| `--ink-600` | `#4A5568` | Secondary text |
| `--ink-400` | `#6B7280` | Placeholder (4.8:1, passes AA), disabled |
| `--line` | `#E4E9F0` | Dividers, card and table borders, secondary buttons |
| `--line-strong` | `#8A94A6` | Borders of inputs, checkboxes, switches (3:1 against white, WCAG 1.4.11) |
| `--paper` | `#FFFFFF` | Cards, dialogs, sidebar, top bar, login page |
| `--canvas` | `#F5F7FA` | Portal page background (light grey; white cards sit on it) |
| `--subtle` | `#F7F9FC` | Input fill, table header row, segmented-tab track |
| `--success-600` / `--success-50` | `#1F7A4D` / `#E8F5EE` | Saved, published, delivered |
| `--warning-600` / `--warning-50` | `#9A6200` / `#FFF4DC` | Incomplete, pending |
| `--danger-600` / `--danger-50` | `#B3261E` / `#FDECEA` | Errors, destructive (`--danger-700` `#8F1E18` for hover) |
| `--info-600` / `--info-50` | `#255F99` / `#EEF5FC` | Neutral notices |

Contrast: every text pair above passes AA (4.5:1), checked by `apps/web/src/styles/tokens.test.ts`. `--brand-500` never carries text; text, links and buttons use `--brand-600` or darker. Portal pages sit on the grey `--canvas`; content groups are white cards (`--line` border, `--shadow-1`, `--radius-lg`). Not every block needs a card: page headers, tabs and notices sit directly on the canvas.

### Changing the brand colour

The colour is a placeholder until the school confirms its own (Q27). To change it:

1. Edit the block marked "Brand colour" at the top of `apps/web/src/styles/tokens.css`. Give it a full scale from light to dark, with the school's main colour as `--brand-600`. A ready-made scale (for example from Tailwind's palette or a scale generator) works best.
2. Set `BRAND_THEME_COLOUR` in `apps/web/src/config/brand.ts` to the new `--brand-600` (the phone's browser bar colour).
3. Update the table above, then run `pnpm --filter @asafa/web test`. `tokens.test.ts` fails if any text or control falls below WCAG AA, or if the two files disagree.

No component names a colour directly, so nothing else changes.

### Typography

- **One family for everything:** *Geist* (400, 500, 600, 700), chosen by Haneef on 4 Dec 2026 over Instrument Sans, Figtree and Plus Jakarta Sans. Fraunces is dropped from the web app (v0.4). `font-variant-numeric: tabular-nums` on all numeric table cells and scores.
- Loaded via `next/font` (self-hosted, `display: swap`), in `apps/web/src/app/layout.tsx` only.
- The PDFs (report card, broadsheet, credential slips) embed Geist too (`apps/api/assets/fonts/Geist-*.ttf`, OFL), done in BE-5.1 (5 Dec 2026).

| Token | Size / line height | Use |
|---|---|---|
| `text-display` | 40/44 (mobile 30/34) | Website hero only |
| `text-h1` | 26/32, 700, −0.02em | Page titles, after a 40 × 4 px `--brand-600` bar |
| `text-h2` | 20/28 | Section titles |
| `text-h3` | 16/24, 600 | Card titles |
| `text-body` | 15/22 | Default |
| `text-control` | 16/24 | Text in inputs (16 px so iPhones do not zoom in on focus) |
| `text-stat` | 28/36, 700 | The number in a `StatTile` |
| `text-small` | 13/18 | Meta, helper text |
| `text-micro` | 12/16, 600 | Badges; in capitals only as a `CardLabel` |

### Space, radius, elevation

- Spacing scale: 4 px base (`1`=4, `2`=8, `3`=12, `4`=16, `6`=24, `8`=32, `12`=48).
- Radius: `--radius-sm` 6 px (menu items), `--radius-md` 10 px (buttons, inputs, tabs), `--radius-lg` 16 px (cards, tiles, notices, dialogs). Badges are pills.
- Elevation: cards have a `--line` border plus `--shadow-1` (very soft); `--shadow-2` for dialogs and menus. Solid buttons get `--shadow-press`, a 2 px darker bottom edge, so they read as pressable; secondary buttons a lighter one.
- Touch targets ≥ 44 × 44 px.

### Motion

150–200 ms ease-out for hovers, menus and dialogs. No bouncing, no page-load animations in the portal. Respect `prefers-reduced-motion`.

## Layout

**Portal shell**
- Desktop (≥ 1024 px): left sidebar 248 px, white with a `--line` right border; active item has a `--brand-50` fill, `--brand-600` text and a 3 px `--brand-600` indicator; school crest and name at top; user menu at bottom. Content area max width 1280 px on `--canvas`.
- Tablet and mobile: slim white top bar with the crest, a role badge ("Admin"), the account avatar and, for Admins, the menu button on the right (navigation opens in a sheet from the right). Teachers and students get a bottom tab bar (max 4 items) because they mostly use phones.
- Page header: a short `--brand-600` bar, the title with an optional small icon, a one-line description, primary action on the right (full-width buttons under the title on mobile).
- Content sits on the grey `--canvas`; sidebar and top bar are white.

**Login and change password**
- One centred column (max 400 px) on white, on phones and desktop: crest, "Welcome back" (32 px bold), one line under it, fields, a full-width large primary button, then the help line "Forgotten your password? Ask the school office to reset it." (no email, so no reset link).

**Website** (FE-8, built 14 Dec 2026)
- **Its own palette, from the school's flyer (Haneef, 13 and 14 Dec 2026):** navy `#0B1A2D`, gold `#CDAD82`, light gold `#E6D3B3`, cream `#F8F1E9`. Navy leads; gold is the accent; white pages. The portal keeps its blue.
- **How it is scoped:** `apps/web/src/styles/site-theme.css` re-points `--brand-*` to a navy scale and adds `--accent-*` (gold and cream) inside `[data-theme='site']`, which `SiteShell` sets. Shared components (buttons, links, focus ring) turn navy on the website with no code change. `SITE_THEME_COLOUR` in `config/brand.ts` is the website's browser bar colour. `tokens.test.ts` checks the website palette against the same pairs as the portal, plus the gold pairs.
- **Gold rules:** gold (`accent-500`) is a fill: the one "Enquire" button per view (navy text on gold), thin rules, journey-line marks, the motto on navy. Never gold text on white or cream, never white text on gold. Gold-toned text on light surfaces uses `accent-800`.
- **Cream** (`accent-50`) tints one or two section bands per page, never the whole page background (cream pages read as generated design, see "Avoid").
- **One family:** Geist, as in the portal. No serif.
- White header with a 4 px navy rule along the top: the school's logo from Settings (or the placeholder crest), the name, links, "Portal login" as a text link and "Enquire" in gold. On phones and tablets the links open in a sheet. Navy footer with the address, phones, WhatsApp, email and links.
- Copy lives in one file, `apps/web/src/content/site.ts`. The school's name, motto, address and main phone come from Settings.
- Real photographs (school supplies). Until then: no stock photos of other schools; the home page shows the crest and Qur'an 20:114 on cream where the photograph will go (`TODO(content)`).

## Components and patterns

Build these once in FE-0 / FE-1 and reuse:

| Component | Notes |
|---|---|
| `Button` | variants: primary (`--brand-600`; one per screen), secondary (white, light border), ghost, destructive; sizes `sm`, `md` (44 px), `lg` (48 px, the single main action of a form). Small "Edit" actions on cards are `secondary sm` with `rounded-full`. No accent variant while the palette has no accent (Q27). Loading state keeps width |
| `Input`, `Select`, `Combobox`, `DatePicker`, `PhoneInput`, `PasswordInput` | 48 px tall, `--radius-md`, `--subtle` fill turning white on focus, `--line-strong` border (3:1). Label above in `--ink-600` semibold, helper below, error in danger-600 with icon. Required is the default; optional fields say "(optional)". `PasswordInput` has a show/hide button. `PhoneInput` accepts every Nigerian format (`0803…`, `803…`, `234…`, `+234…`) and formats as `0803 123 4567` (no `+234` prefix box: next to a local number it reads as a contradiction) |
| `DataTable` | TanStack Table; sticky header; sortable; row click; pagination or "load more"; becomes stacked cards below 640 px; skeleton rows while loading |
| `EmptyState` | Short sentence + one action. No illustrations needed |
| `StatusBadge` | Draft, Not started, In progress, Incomplete, Ready, Published, Unpublished, Sent, Delivered, Failed (fixed colour per status; Not started and In progress are a class's results progress, FE-4.3) |
| `ConfirmDialog` | Title states the consequence ("Publish JSS2 A First Term results and text 42 parents?"). Costly actions need typing the class name or ticking a checkbox |
| `OneTimeSecret` | Shows a generated password large, monospace, with Copy and "I have noted it" button. Warns it will not be shown again. Cannot be dismissed by clicking outside |
| `ScoreGrid` | See below |
| `SmsCostPreview` | Characters, segments, recipients, estimated units; warns about non-GSM characters |
| `Card`, `CardLabel` | White, `--radius-lg`, border + `--shadow-1`. `CardLabel` is the small-capitals title of a settings or facts card ("CURRENT TERM") with a one-line `CardDescription` |
| `Tabs` | Segmented: grey track, selected tab a white pill with `--brand-700` text |
| `StatTile` | Label, big number, hint; links to where you act on the number. No tiles nobody acts on |
| `Notice` | Tinted banner (info, warning, danger, success): what needs attention, why, and one link to fix it |
| `PageHeader`, `Section`, `Breadcrumbs`, `Toast` | |

**Score entry grid (teacher's most-used screen)**
- One row per student (Admission Number, name), columns Test 1 (/20), Test 2 (/20), Exam (/60), Total, Grade, status.
- Keyboard: Enter or Tab moves right then to the next row; arrow keys move between cells; typing `a` or `abs` sets ABS.
- Invalid values highlighted immediately with the limit shown ("max 20"). Total and grade update live (shared scoring functions).
- Autosave changed rows after 1.5 s idle and on blur, with a clear "Saving… / Saved 10:42 / Not saved, retry" indicator. Unsaved edits are kept in memory and in `localStorage` (try/catch) so a dropped connection does not lose work.
- Mobile: one student per card with large numeric inputs (`inputMode="numeric"`), next/previous buttons.
- Locked (published) state: read-only with a banner explaining who can unpublish.

**Report card (HTML and PDF)** (the school's template, 13 Dec 2026; ADR-0021 for signatures, ADR-0023 for photos)
- A4 portrait, one page for up to about 16 subjects. Header: crest, school name (display weight of the chosen family), tagline (if set), "Motto: …", address; on the right "Student’s Report Card" and "First Term, 2026/2027". The term is text, never checkboxes.
- Student block: Student’s name (SURNAME first in caps), Admission Number, Class, Session, Term.
- Student photo (ADR-0023), only when Settings → Report card → "Student photos" is on and the student has one. It sits at the right end of the student block, directly under the header, at passport proportions (3:4) with a thin border:
  - PDF: 54×72 pt (about 19×25 mm).
  - HTML: 60×80 px on phones, 72×96 px from 640 px, 60×80 px in print.
  - Beside a photo the details take two rows, as on the PDF. Without a photo the block is unchanged, with no empty box.
- Table: S/N | Subject | Test 1 (20) | Test 2 (20) | Exam (60) | Total (100) | Grade | Class average | Position. Only the subjects the student offers. No per-subject remark: the grade key replaces it. Numbers right-aligned, tabular. Grade, class average and position follow the Settings switches. Below 640 px each subject is a compact block (name, total and grade; T1/T2/Exam; class average and position).
- Grade key: one line under the table ("A 80–100 Excellent · B 70–79 Very Good · …"), each band kept on one line.
- Summary strip: Total score (x of y), Average, Position in class, Number of students. "n of m subjects complete" only while the card is incomplete.
- Two panels side by side (stacked on phones), each three ruled lines tall: "Affective domain (out of 10)", six traits in two columns of three with the score only ("8", not "8/10") and no bars, to save ink; "Attendance (days)": times school opened, present, absent. Thin rules between lines, and between the two trait columns.
- Remarks: class teacher’s and head’s (title from Settings, default "Head Teacher"), each with its signature image over a line and the signer underneath.
- Next term begins (if set), last.
- Print CSS: no navigation, no colours that waste ink (thin brand or black lines only), page breaks avoided inside rows.

## Content style

- Dates: `2 Dec 2026`; with time `2 Dec 2026, 10:42`. Session `2026/2027`. Terms "First Term", "Second Term", "Third Term".
- Names in lists: `Bello, Aisha` sortable by surname; elsewhere `Aisha Bello`.
- Phone display: `0803 123 4567` (stored as `+2348031234567`).
- Buttons say what happens: "Publish results", "Send to 312 parents", "Reset password". Not "Submit" or "OK".
- Errors say what to do: "Test 1 must be between 0 and 20." not "Invalid input".
