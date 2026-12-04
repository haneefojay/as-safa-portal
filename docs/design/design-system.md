# Design system

Status: **v0.3, provisional.** Built from the brief (shield logo, mobile first). **Palette:** the brief says navy and gold; on 4 Dec 2026 Haneef asked for blue on white (first sky blue, then the same day a true mid blue, `#2563EB`) with no accent colour until the school confirms its colours (open question Q27). Tokens are named by role (`brand`, `ink`, `line`), so the real palette is a change to `tokens.css` only. Haneef will share reference screenshots; when he does, update this file (tokens and patterns), not individual screens. Two revision rounds per module are included in the contract (brief §12), so get the foundation right in FE-0.

## Principles

1. **Calm and trustworthy.** This is a school's official record. Restraint over decoration. One brand colour (blue) on white; no second accent. Red, green and amber appear only as status.
2. **Built for phones on slow networks.** Every screen works at 360 px wide first, then scales up. Light pages, few requests, skeletons instead of spinners.
3. **Data is the interface.** Teachers and Admins spend their time in tables and forms. Make those excellent: aligned numbers, clear states, keyboard-friendly, fast.
4. **Obvious next step.** Each screen has one primary action. Destructive and costly actions (publish, send SMS, revoke) are clearly different and confirmed.
5. **Plain language.** Short sentences, school vocabulary (session, term, class, subject, report card, broadsheet). No jargon, no exclamation marks.

## Anti-"AI slop" rules

Do not ship:
- Purple/indigo gradients, glassmorphism, neon glows, random blobs, emoji in UI.
- Default shadcn look unchanged (grey-on-white with `slate` and 8 px radius everywhere).
- Inter/Roboto/Arial as the brand typeface.
- Cream backgrounds with a serif display and a clay accent; all-caps eyebrow labels above headings; `→` appended to buttons; middle-dot meta strings everywhere. (These are listed in the `frontend-design` skill as tells of generated design.) Fraunces is used **only** for the website headings and the report card title, never in the portal UI.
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
| `--brand-50` | `#EFF6FF` | Selected rows, active nav fill, subtle notices |
| `--brand-100` | `#DBEAFE` | Hover fills, selection |
| `--brand-200` | `#BFDBFE` | Borders of brand notices |
| `--brand-500` | `#3B82F6` | Icons, crest detail, hover borders, progress. **Never text** (3.7:1 on white) |
| `--brand-600` | `#2563EB` | **The brand colour.** Primary buttons (white text 5.2:1), links, focus ring, active nav text and indicator, top rule |
| `--brand-700` | `#1D4ED8` | Primary button hover |
| `--brand-800` | `#1E40AF` | Primary button pressed; text on `--brand-50`/`--brand-100` (menu highlight, badges, avatar) |
| `--brand-900` | `#1E3A8A` | Website headings, dark brand surfaces |
| `--ink-900` | `#0F1B2D` | Body text, portal headings |
| `--ink-600` | `#4A5568` | Secondary text |
| `--ink-400` | `#6B7280` | Placeholder (4.8:1, passes AA), disabled |
| `--line` | `#E2E8F0` | Dividers, card and table borders |
| `--line-strong` | `#8A94A6` | Borders of inputs, checkboxes, switches (3:1 against white, WCAG 1.4.11) |
| `--paper` | `#FFFFFF` | Cards, dialogs |
| `--canvas` | `#FFFFFF` | Page background (white, as asked) |
| `--subtle` | `#F8FAFC` | Table header row, zebra fill, code blocks |
| `--success-600` / `--success-50` | `#1F7A4D` / `#E8F5EE` | Saved, published, delivered |
| `--warning-600` / `--warning-50` | `#9A6200` / `#FFF4DC` | Incomplete, pending |
| `--danger-600` / `--danger-50` | `#B3261E` / `#FDECEA` | Errors, destructive (`--danger-700` `#8F1E18` for hover) |
| `--info-600` / `--info-50` | `#1D4ED8` / `#EFF6FF` | Neutral notices |

Contrast: every text pair above passes AA (4.5:1), checked by `apps/web/src/styles/tokens.test.ts`. `--brand-500` never carries text; text, links and buttons use `--brand-600` or darker. With an all-white canvas, cards and sections are separated by `--line` borders and spacing, not by tinted backgrounds.

### Changing the brand colour

The colour is a placeholder until the school confirms its own (Q27). To change it:

1. Edit the block marked "Brand colour" at the top of `apps/web/src/styles/tokens.css`. Give it a full scale from light to dark, with the school's main colour as `--brand-600`. A ready-made scale (for example from Tailwind's palette or a scale generator) works best.
2. Set `BRAND_THEME_COLOUR` in `apps/web/src/config/brand.ts` to the new `--brand-600` (the phone's browser bar colour).
3. Update the table above, then run `pnpm --filter @asafa/web test`. `tokens.test.ts` fails if any text or control falls below WCAG AA, or if the two files disagree.

No component names a colour directly, so nothing else changes.

### Typography

Provisional pairing (confirm after screenshots):
- **Display / headings (website, report card title):** *Fraunces* (variable serif, use optical size; weights 600–700). Gives the academic, crest-like feel.
- **UI and body:** *Plus Jakarta Sans* (400, 500, 600, 700) with `font-variant-numeric: tabular-nums` on all numeric table cells and scores.
- Loaded via `next/font` (self-hosted, `display: swap`). The same TTFs are embedded in PDFs (ADR-0011).

| Token | Size / line height | Use |
|---|---|---|
| `text-display` | 40/44 (mobile 30/34) | Website hero only |
| `text-h1` | 28/34 | Page titles |
| `text-h2` | 20/28 | Section titles |
| `text-h3` | 16/24, 600 | Card titles |
| `text-body` | 15/22 | Default |
| `text-small` | 13/18 | Meta, helper text |
| `text-micro` | 12/16, 600, sentence case | Table headers, badges (no all-caps labels) |

### Space, radius, elevation

- Spacing scale: 4 px base (`1`=4, `2`=8, `3`=12, `4`=16, `6`=24, `8`=32, `12`=48).
- Radius: `--radius-sm` 4 px (inputs, badges), `--radius-md` 8 px (cards, buttons), `--radius-lg` 14 px (dialogs, website cards).
- Elevation: borders first, shadows rarely. `--shadow-1` `0 1px 2px rgb(11 31 58 / 0.06)`, `--shadow-2` `0 8px 24px rgb(11 31 58 / 0.10)` (dialogs and menus only).
- Touch targets ≥ 44 × 44 px.

### Motion

150–200 ms ease-out for hovers, menus and dialogs. No bouncing, no page-load animations in the portal. Respect `prefers-reduced-motion`.

## Layout

**Portal shell**
- Desktop (≥ 1024 px): left sidebar 248 px, white with a `--line` right border; active item has a `--brand-50` fill, `--brand-600` text and a 3 px `--brand-600` indicator; school crest and name at top; user menu at bottom. Content area max width 1280 px on `--canvas`.
- Tablet and mobile: top bar with crest, page title and menu button; navigation in a sheet. Teachers and students get a bottom tab bar (max 4 items) because they mostly use phones.
- Page header: title, short description (optional), primary action on the right (full-width button under the title on mobile).

**Website**
- **Paused until the school supplies content (Haneef, 4 Dec 2026).** For now the site is a frame (crest, "Portal login") and a "coming soon" home page that points to the portal. FE-8 adds the navigation, the phone menu, "Enquire" and the full footer.
- White header with a 2 px `--brand-600` rule along the top, crest left, links right, "Enquire" as the primary button.
- Real photographs (school supplies). Until then: neutral placeholders with `TODO(content)`, not stock photos of other schools.

## Components and patterns

Build these once in FE-0 / FE-1 and reuse:

| Component | Notes |
|---|---|
| `Button` | variants: primary (`--brand-600`; one per screen), secondary (outline), ghost, destructive. No accent variant while the palette has no accent (Q27). Loading state keeps width |
| `Input`, `Select`, `Combobox`, `DatePicker`, `PhoneInput` | Label above, helper below, error in danger-600 with icon. `PhoneInput` accepts every Nigerian format (`0803…`, `803…`, `234…`, `+234…`) and formats as `0803 123 4567` (no `+234` prefix box: next to a local number it reads as a contradiction) |
| `DataTable` | TanStack Table; sticky header; sortable; row click; pagination or "load more"; becomes stacked cards below 640 px; skeleton rows while loading |
| `EmptyState` | Short sentence + one action. No illustrations needed |
| `StatusBadge` | Draft, Incomplete, Ready, Published, Unpublished, Sent, Delivered, Failed (fixed colour per status) |
| `ConfirmDialog` | Title states the consequence ("Publish JSS2 A First Term results and text 42 parents?"). Costly actions need typing the class name or ticking a checkbox |
| `OneTimeSecret` | Shows a generated password large, monospace, with Copy and "I have noted it" button. Warns it will not be shown again. Cannot be dismissed by clicking outside |
| `ScoreGrid` | See below |
| `SmsCostPreview` | Characters, segments, recipients, estimated units; warns about non-GSM characters |
| `PageHeader`, `Section`, `Card`, `Tabs`, `Breadcrumbs`, `Toast` | |

**Score entry grid (teacher's most-used screen)**
- One row per student (Admission Number, name), columns Test 1 (/20), Test 2 (/20), Exam (/60), Total, Grade, status.
- Keyboard: Enter or Tab moves right then to the next row; arrow keys move between cells; typing `a` or `abs` sets ABS.
- Invalid values highlighted immediately with the limit shown ("max 20"). Total and grade update live (shared scoring functions).
- Autosave changed rows after 1.5 s idle and on blur, with a clear "Saving… / Saved 10:42 / Not saved, retry" indicator. Unsaved edits are kept in memory and in `localStorage` (try/catch) so a dropped connection does not lose work.
- Mobile: one student per card with large numeric inputs (`inputMode="numeric"`), next/previous buttons.
- Locked (published) state: read-only with a banner explaining who can unpublish.

**Report card (HTML and PDF)**
- A4 portrait. Header: crest, school name (Fraunces), motto, address; title "Report Card: First Term, 2026/2027".
- Student block: name (SURNAME first in caps), Admission Number, class, session, term.
- Table: Subject | Test 1 (20) | Test 2 (20) | Exam (60) | Total (100) | Grade | Remark. Numbers right-aligned, tabular.
- Summary: total, average, position (if enabled), grade key.
- Comments: class teacher; principal (if enabled). Next term begins (if set).
- Print CSS: no navigation, no colours that waste ink (thin brand or black lines only), page breaks avoided inside rows.

## Content style

- Dates: `2 Dec 2026`; with time `2 Dec 2026, 10:42`. Session `2026/2027`. Terms "First Term", "Second Term", "Third Term".
- Names in lists: `Bello, Aisha` sortable by surname; elsewhere `Aisha Bello`.
- Phone display: `0803 123 4567` (stored as `+2348031234567`).
- Buttons say what happens: "Publish results", "Send to 312 parents", "Reset password". Not "Submit" or "OK".
- Errors say what to do: "Test 1 must be between 0 and 20." not "Invalid input".
