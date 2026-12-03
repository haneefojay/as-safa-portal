# ADR-0002: Monorepo layout and tooling

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §8

## Context

The brief fixes a TypeScript monorepo with pnpm and Turborepo, one Next.js app, one NestJS API with a worker, and a shared package. We need exact layout and tool versions so every agent produces the same structure.

## Decision

```
.
├── apps/
│   ├── web/                 # Next.js (App Router): website + portal + parent results page
│   └── api/                 # NestJS API + worker entrypoint; owns Prisma
│       ├── prisma/          # schema.prisma, migrations/, seed.ts
│       └── src/
│           ├── main.ts      # HTTP API entry
│           ├── worker.ts    # BullMQ worker entry (same codebase, different process)
│           └── modules/     # one folder per domain module
├── packages/
│   ├── shared/              # Zod schemas, types, constants, pure helpers (no Prisma, no Node-only APIs)
│   ├── eslint-config/       # shared lint config
│   └── tsconfig/            # shared tsconfig bases
├── infra/                   # docker-compose files, nginx config, backup scripts
├── docs/                    # all documentation except AGENTS.md and CLAUDE.md
├── AGENTS.md
└── CLAUDE.md
```

Tooling:
- **Node:** current LTS at Phase 0 (Node 24 if available on the VPS image; otherwise 22). Pinned in `.nvmrc` and `engines`.
- **pnpm:** pinned with the `packageManager` field. Corepack enabled.
- **Turborepo:** tasks `build`, `dev`, `lint`, `typecheck`, `test`, `test:e2e`. Caching on.
- **TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true` in all packages.
- **Lint and format:** ESLint (flat config) and Prettier. One shared config.
- **Versions:** every dependency is pinned to an exact version (no `^` or `~`) in all `package.json` files. Upgrades are deliberate.
- **Package names:** `@asafa/web`, `@asafa/api`, `@asafa/shared`, `@asafa/eslint-config`, `@asafa/tsconfig`.
- **Commits:** Conventional Commits (`feat(api): ...`, `fix(web): ...`). One phase sub-step per PR where practical.
- **Git hooks:** `lefthook` runs lint-staged (Prettier + ESLint on staged files) on pre-commit and `typecheck` on pre-push.

`packages/shared` is built as a plain TypeScript package consumed by both apps. It must stay free of Prisma, NestJS and Next.js imports so it can run in the browser.

## Consequences

- Good: one place for score limits, roles and validation, used by both the API and the forms.
- Bad: shared package changes rebuild both apps; acceptable at this size.
- Follow-up: Phase BE-0 creates this layout and the CI workflow.

## Alternatives considered

- **Nx:** heavier and more configuration than this project needs.
- **Separate repos:** duplicates the shared schemas and slows down agents.
