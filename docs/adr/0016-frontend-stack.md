# ADR-0016: Frontend stack and UI foundation

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §8, §10; `docs/design/design-system.md`

## Context

One Next.js app serves the website, the portal and the parent results page. The UI must look polished and specific to the school, not like a generic template. Users are on phones with slow connections.

## Decision

**Framework**
- Next.js (App Router), React, TypeScript strict. Latest stable at Phase FE-0, pinned exactly. `output: "standalone"` for Docker.
- Route groups: `app/(site)/…` public website, `app/(portal)/…` logged-in portal, `app/(auth)/…` login and change-password, `app/r/[token]` parent results page.

**UI foundation**
- **Tailwind CSS** (v4) with design tokens defined as CSS variables in `apps/web/src/styles/tokens.css` (see the design system).
- **shadcn/ui** components copied into `apps/web/src/components/ui/` and restyled to our tokens. We own this code; restyle freely. Do not ship shadcn's default look unchanged.
- Icons: `lucide-react`. Toasts: `sonner`. Dates: `date-fns` with `Africa/Lagos`.
- Tables: **TanStack Table** for student lists, score entry and the broadsheet.
- Forms: `react-hook-form` + `@hookform/resolvers/zod` with schemas from `@asafa/shared`.
- Server state: **TanStack Query** for client components. Server components fetch with a small `apiServer()` helper that forwards the session cookie to `API_INTERNAL_URL`.

**Data fetching rules**
- Browser calls go to the same origin `/api/v1/...` (Nginx routes it), with `credentials: "include"` and the `X-Requested-With: asafa-web` header, through one `apiClient` in `src/lib/api-client.ts` that maps the error shape (ADR-0004) to typed errors.
- Auth gating in `middleware.ts` only redirects when the session cookie is missing. Real authorization is the API's job; the portal layout calls `/auth/me` and redirects by role or to `/change-password`.

**Performance (slow mobile networks)**
- The parent page `/r/[token]` is a server component, no client JS beyond what is essential, page weight under 100 KB excluding the logo, system-font fallback while web fonts load (`font-display: swap`), works without JavaScript.
- Portal: route-level code splitting, no heavy chart libraries, images through `next/image`.

**Quality bar**
- Read `docs/design/design-system.md` and use the installed frontend skills (`.claude/skills/`) before building any screen.
- Accessibility: WCAG 2.2 AA contrast, every input labelled, keyboard reachable, focus visible.
- Every data screen has loading (skeleton), empty, error and success states.

## Consequences

- Good: we own every component; consistent look; shared validation.
- Bad: shadcn components need restyling effort up front (FE-0).

## Alternatives considered

- **MUI / Mantine:** faster start, but a recognisable generic look and heavier bundles.
- **Separate website app:** duplicates design tokens and deployment; the brief chose one app.
