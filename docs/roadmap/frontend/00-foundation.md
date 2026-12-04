# FE-0: Foundation and design system

- **Goal:** the Next.js app runs inside the monorepo with the design tokens, fonts, restyled base components, layout shells and API client in place, so every later screen is built from the same parts.
- **Target:** 3–4 Dec 2026.
- **Backend:** BE-0 (health endpoint).
- **Read first:** ADR-0016, `docs/design/design-system.md`, `.claude/skills/asafa-ui/SKILL.md`.

---

## FE-0.1 App scaffold

**Build**
- `apps/web`: Next.js App Router, TypeScript strict, `output: "standalone"`, ESLint from `@asafa/eslint-config`.
- Route groups: `(site)`, `(auth)`, `(portal)`, and `r/[token]`; placeholder pages for each.
- `next.config` rewrites `/api/:path*` to `API_INTERNAL_URL` in development only (Nginx does it in production).
- Env schema (`src/env.ts`, Zod): `API_INTERNAL_URL`, `NEXT_PUBLIC_APP_NAME`, `REVALIDATE_SECRET`.
- Vitest + Testing Library set up; Playwright installed with a smoke test (home page loads).

**Done when:** `pnpm dev` serves `/`, `/login`, `/r/test` placeholders; CI runs web lint, typecheck and tests.

## FE-0.2 Tokens, fonts and Tailwind

**Build**
- `src/styles/tokens.css` with every token from the design system (colour, type scale, radius, shadow, spacing), mapped in the Tailwind theme. No raw hex in components (add an ESLint rule or a grep check in CI for `#[0-9a-f]{6}` in `src/components` and `src/app`).
- Fonts via `next/font/google` (self-hosted at build): Fraunces (display) and Plus Jakarta Sans (UI). Utility classes `font-display`, `font-ui`, `tabular-nums` on numeric cells by default in tables.
- Print stylesheet base (`@media print`): hide navigation, A4 margins.

**Done when:** a `/dev/tokens` page (development only) shows colours, type scale and spacing; contrast of text tokens checked against AA.

## FE-0.3 Base components

**Build** (in `src/components/ui/`, shadcn/ui source restyled to our tokens; in `src/components/` for composites):
`Button`, `Input`, `Textarea`, `Select`, `Combobox` (searchable, for class/subject/teacher pickers), `Checkbox`, `RadioGroup`, `Switch`, `DatePicker` (DD/MM/YYYY display), `PhoneInput`, `Label`, `FormField` (label + control + helper + error), `Dialog`, `ConfirmDialog`, `Sheet`, `DropdownMenu`, `Tabs`, `Badge`, `StatusBadge`, `Card`, `Skeleton`, `Toast` (sonner), `Tooltip`, `Pagination`, `EmptyState`, `ErrorState`, `PageHeader`, `DataTable` (TanStack Table; sortable, server pagination, stacked cards below 640 px), `OneTimeSecret`.

Each component: keyboard accessible, visible focus ring (`brand-700`, 2 px offset; palette per Q27), `aria-*` correct, works at 360 px.

**Tests:** Vitest for `PhoneInput` (formats and returns E.164 via shared helper), `OneTimeSecret` (cannot close before acknowledging, copy works), `DataTable` (stacked mode under breakpoint).

**Done when:** a `/dev/components` page (development only) shows every component in each state; Haneef approves the look (this is design revision round 1 for the foundation).

## FE-0.4 API client, auth context and shells

**Build**
- `src/lib/api-client.ts`: `fetch` wrapper with `credentials: "include"`, `X-Requested-With: asafa-web`, JSON parsing, typed `ApiError` from the ADR-0004 shape, mapping of error codes to friendly messages (`src/lib/error-messages.ts`).
- `src/lib/api-server.ts`: server-side fetch forwarding the incoming cookie to `API_INTERNAL_URL`.
- TanStack Query provider with sensible defaults (`retry: 1` for GET, none for mutations, `staleTime: 30s`), and a global handler: 401 → redirect to `/login?next=…`, 403 `PASSWORD_CHANGE_REQUIRED` → `/change-password`.
- `middleware.ts` (named `src/proxy.ts` since Next.js 16 renamed the file convention; same behaviour): if no `asafa_sid` cookie and path is in `(portal)` → redirect to `/login`.
- Layout shells: `PortalShell` (sidebar on desktop, top bar + sheet on mobile, bottom tab bar for TEACHER and STUDENT), `SiteShell` (website header and footer), `AuthShell` (centred card with crest).
- Navigation config per role in `src/config/navigation.ts`.

**Done when:** shells render at 360/768/1280 px with placeholder content; error mapping unit-tested.

---

## Phase exit criteria

- Every later phase can build screens using only these components and tokens.
- The `/dev/*` pages are excluded from production builds.
