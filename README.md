# As-Safa Academy: School Portal and Website

School portal (results, report cards, SMS to parents) and website for As-Safa Academy, Agbara-Igbesa, Ogun State.

- **Start here:** [`docs/README.md`](docs/README.md) and [`docs/roadmap/roadmap-index.md`](docs/roadmap/roadmap-index.md)
- **Agents:** [`AGENTS.md`](AGENTS.md) (Claude Code also reads [`CLAUDE.md`](CLAUDE.md))

## Quick start

> Filled in by BE-0 / FE-0. Target: a fresh clone runs in under 10 minutes.

```bash
corepack enable
pnpm install
cp .env.example .env
docker compose -f infra/docker-compose.dev.yml up -d
pnpm db:migrate && pnpm db:seed
pnpm dev
```

Stack: pnpm + Turborepo · Next.js · NestJS · PostgreSQL + Prisma · Redis + BullMQ · PDFKit · ExcelJS · Docker Compose + Nginx.
