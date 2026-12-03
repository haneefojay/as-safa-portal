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
pnpm dev                                               # API on :4000 and the worker
curl http://localhost:4000/api/v1/health               # {"status":"ok","db":"ok","redis":"ok",...}
```

The web app joins `pnpm dev` in FE-0, and `pnpm db:seed` gets real seed data in BE-2.5. API docs: http://localhost:4000/api/v1/docs (when `ENABLE_API_DOCS=true`).

**Checks** (the same as CI):

```bash
pnpm lint && pnpm typecheck && pnpm test
docker compose -f infra/docker-compose.test.yml up -d
DATABASE_URL=postgresql://asafa:asafa_test_password@127.0.0.1:55432/asafa_test pnpm --filter @asafa/api db:deploy
pnpm test:e2e
```

**Report card PDF spike:** `pnpm --filter @asafa/api pdf:spike` writes `apps/api/tmp/report-card-spike.pdf`.

Stack: pnpm + Turborepo · Next.js · NestJS · PostgreSQL + Prisma · Redis + BullMQ · PDFKit · ExcelJS · Docker Compose + Nginx.
