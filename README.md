# As-Safa Academy: School Portal and Website

School portal (results, report cards, SMS to parents) and website for As-Safa Academy, Agbara-Igbesa, Ogun State.

- **Start here:** [`docs/README.md`](docs/README.md) and [`docs/roadmap/roadmap-index.md`](docs/roadmap/roadmap-index.md)
- **Agents:** [`AGENTS.md`](AGENTS.md) (Claude Code also reads [`CLAUDE.md`](CLAUDE.md))

## Quick start

Needs Node 24 (`.nvmrc`), Docker, and Corepack for pnpm. Target: a fresh clone runs in under 10 minutes.

```bash
corepack enable
pnpm install
cp .env.example .env
docker compose -f infra/docker-compose.dev.yml up -d   # Postgres 16 + Redis 7 on 127.0.0.1
pnpm db:migrate
pnpm db:seed                                           # made-up school; superadmin / SEED_SUPERADMIN_PASSWORD
pnpm dev                                               # web on :3000, API on :4000 and the worker
curl http://localhost:4000/api/v1/health               # {"status":"ok","db":"ok","redis":"ok",...}
```

The web app proxies `/api` to the API in development. Design pages (development only): http://localhost:3000/dev/tokens, `/dev/components`, `/dev/shells`. API docs: http://localhost:4000/api/v1/docs (when `ENABLE_API_DOCS=true`).

**Checks** (the same as CI):

```bash
pnpm lint && pnpm typecheck && pnpm test
docker compose -f infra/docker-compose.test.yml up -d
DATABASE_URL=postgresql://asafa:asafa_test_password@127.0.0.1:55432/asafa_test pnpm --filter @asafa/api db:deploy
pnpm test:e2e
pnpm --filter @asafa/web build && pnpm --filter @asafa/web test:pw   # Playwright smoke
```

**Report card PDF spike:** `pnpm --filter @asafa/api pdf:spike` writes `apps/api/tmp/report-card-spike.pdf`.

Stack: pnpm + Turborepo · Next.js · NestJS · PostgreSQL + Prisma · Redis + BullMQ · PDFKit · ExcelJS · Docker Compose + Nginx.
