---
name: asafa-ui
description: As-Safa Academy portal and website UI rules. Use for any frontend work in apps/web - building or changing screens, components, forms, tables, the report card, the parent results page or website pages. Read before frontend-design and web-design-guidelines; this project's design system wins where they differ.
---

# As-Safa UI

You are building the UI for a Nigerian school's results portal and website. Users: Admins at a desk, teachers mostly on phones, students on shared phones, parents opening an SMS link on cheap Android phones with slow data.

## Before you build

1. Read `docs/design/design-system.md` (tokens, typography, components, patterns, anti-slop rules).
2. Read the frontend roadmap sub-phase you are working on (`docs/roadmap/frontend/`).
3. Check `apps/web/src/components/` for an existing component before creating one. Extend, do not duplicate.
4. If Haneef has supplied reference screenshots (in `docs/design/references/`), study them first.

## Rules

- **Tokens only.** Colours, radius, shadow and type come from `src/styles/tokens.css` via Tailwind. No raw hex, no ad-hoc font sizes.
- **Mobile first at 360 px.** Then 768 and 1280. Tables become stacked cards below 640 px. Touch targets at least 44 px.
- **One brand colour, no accent (provisional palette, Q27: sky blue on white).** Use `brand-*` tokens, never hue names. `brand-500` (sky blue) is for indicators, icons and fills, never text; text, links and primary buttons use `brand-700` or darker. One primary button per screen. Separate areas with `line` borders and spacing, not tinted backgrounds.
- **Numbers align.** Scores, totals, averages and positions use `tabular-nums`, right-aligned in tables.
- **Every data view has four states:** loading (skeleton shaped like the content), empty (one sentence + one action), error (what happened + what to do + retry), success.
- **Costly or destructive actions** (publish, unpublish, send SMS, revoke, reset password, import commit) use `ConfirmDialog` that states the consequence with real numbers ("Text 42 parents, about 42 units").
- **One-time passwords** only through `OneTimeSecret`.
- **Forms:** schemas from `@asafa/shared`; label above, helper below, inline errors; first error focused on submit; correct `inputMode` and `autocomplete`; `PhoneInput` for phones.
- **Copy:** plain English, sentence case, school vocabulary (session, term, class, subject, report card, broadsheet). Buttons say what happens ("Publish results", not "Submit"). Errors say how to fix. No exclamation marks, no emoji.
- **Dates and names:** `2 Dec 2026`; lists show `Bello, Aisha`; phones `0803 123 4567`.
- **Performance:** server components by default; client components only for interactivity; no heavy libraries without asking. The parent page `/r/[token]` must work with JavaScript disabled.
- **Accessibility:** WCAG 2.2 AA, visible focus ring, labelled controls, `aria-live` for save status and toasts, respect `prefers-reduced-motion`.

## Avoid (generic AI look)

Purple/indigo gradients, glassmorphism, glow, decorative blobs, emoji, default shadcn grey look, Inter/Roboto as the brand face, all-caps eyebrow labels above every heading, identical rounded cards for everything, stat cards nobody acts on, fade-up animations on every section, `→` appended to every link, lorem ipsum. Use realistic Nigerian names, classes and subjects in placeholders.

## After you build

- Check the screen at 360, 768 and 1280 px (screenshot if you can).
- Run the `web-design-guidelines` review on the files you changed and fix findings.
- Remove one unnecessary element before calling it done.
