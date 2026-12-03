# Design system

Status: **v0.1, provisional.** Built from the brief (navy and gold, shield logo, mobile first). Haneef will share reference screenshots; when he does, update this file (tokens and patterns), not individual screens. Two revision rounds per module are included in the contract (brief §12), so get the foundation right in FE-0.

## Principles

1. **Calm and trustworthy.** This is a school's official record. Restraint over decoration. Navy carries the brand; gold is an accent, used sparingly.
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

| Token | Value | Use |
|---|---|---|
| `--navy-950` | `#06122A` | Darkest surfaces (site footer) |
| `--navy-900` | `#0B1F3A` | **Primary brand**, sidebar, headings on light |
| `--navy-800` | `#13305A` | Primary button hover |
| `--navy-700` | `#1C4078` | Links, focus ring base |
| `--navy-100` | `#E6ECF5` | Selected rows, subtle fills |
| `--navy-50` | `#F3F6FA` | App background tint |
| `--gold-600` | `#A8841C` | Gold text on white (large text only, ≥ 18 px bold) |
| `--gold-500` | `#C9A227` | **Accent**: active nav indicator, crest details, key highlights |
| `--gold-300` | `#E3C866` | Accent on navy backgrounds |
| `--gold-100` | `#F8F0D4` | Highlight background (e.g. "Published" banner) |
| `--ink-900` | `#1A1A17` | Body text |
| `--ink-600` | `#57564F` | Secondary text |
| `--ink-400` | `#8F8D84` | Placeholder, disabled |
| `--line` | `#E1E6EE` | Borders (cool grey, from the navy family) |
| `--paper` | `#FFFFFF` | Cards |
| `--canvas` | `#F5F7FA` | Page background (cool, navy-tinted off-white; deliberately not cream, which reads as a generated-design default) |
| `--success-600` / `--success-50` | `#1F7A4D` / `#E8F5EE` | Saved, published, delivered |
| `--warning-600` / `--warning-50` | `#9A6200` / `#FFF4DC` | Incomplete, pending |
| `--danger-600` / `--danger-50` | `#B3261E` / `#FDECEA` | Errors, destructive |
| `--info-600` / `--info-50` | `#1C4078` / `#E6ECF5` | Neutral notices |

Contrast: body text on `--canvas` and `--paper` passes AA. **Gold (`--gold-500`) never carries small text on white**; use it for fills, borders and icons, with navy text on gold fills.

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
- Desktop (≥ 1024 px): left sidebar 248 px, navy-900 background, white text, gold 3 px indicator on the active item; school crest and name at top; user menu at bottom. Content area max width 1280 px on `--canvas`.
- Tablet and mobile: top bar with crest, page title and menu button; navigation in a sheet. Teachers and students get a bottom tab bar (max 4 items) because they mostly use phones.
- Page header: title, short description (optional), primary action on the right (full-width button under the title on mobile).

**Website**
- Navy header with gold hairline, crest left, links right, "Enquire" button in gold with navy text.
- Real photographs (school supplies). Until then: neutral placeholders with `TODO(content)`, not stock photos of other schools.

## Components and patterns

Build these once in FE-0 / FE-1 and reuse:

| Component | Notes |
|---|---|
| `Button` | variants: primary (navy), accent (gold fill, navy text; one per screen max), secondary (outline), ghost, destructive. Loading state keeps width |
| `Input`, `Select`, `Combobox`, `DatePicker`, `PhoneInput` | Label above, helper below, error in danger-600 with icon. `PhoneInput` shows `+234` prefix and formats as `0803 123 4567` |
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
- Print CSS: no navigation, no colours that waste ink (navy lines only), page breaks avoided inside rows.

## Content style

- Dates: `2 Dec 2026`; with time `2 Dec 2026, 10:42`. Session `2026/2027`. Terms "First Term", "Second Term", "Third Term".
- Names in lists: `Bello, Aisha` sortable by surname; elsewhere `Aisha Bello`.
- Phone display: `0803 123 4567` (stored as `+2348031234567`).
- Buttons say what happens: "Publish results", "Send to 312 parents", "Reset password". Not "Submit" or "OK".
- Errors say what to do: "Test 1 must be between 0 and 20." not "Invalid input".
