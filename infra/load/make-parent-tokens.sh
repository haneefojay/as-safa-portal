#!/usr/bin/env bash
# STAGING ONLY. Creates one extra parent link for every student in every published class of the
# active term and prints the tokens, comma-separated, for parent-links.js. Links are stored as
# hashes, so a load test cannot reuse the ones already texted. Existing links keep working.
#
#   TOKENS=$(infra/load/make-parent-tokens.sh)
#
# Never run it on the school's live server: it creates working links to real children's results.
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ${ALLOW_LOAD_TEST_LINKS:-} != yes ]]; then
  echo "This creates working results links. On staging only, run with ALLOW_LOAD_TEST_LINKS=yes." >&2
  exit 2
fi

docker compose -f docker-compose.prod.yml --env-file .env.production exec -T api node -e '
const { PrismaClient } = require("./dist/generated/prisma/client.js");
const { PrismaPg } = require("@prisma/adapter-pg");
const { generateParentToken, hashParentToken } = require("./dist/modules/parent-links/parent-link-token.js");
(async () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const term = await prisma.term.findFirstOrThrow({ where: { isActive: true } });
  const published = await prisma.resultPublication.findMany({
    where: { termId: term.id, status: "PUBLISHED" },
    select: { classId: true },
  });
  const enrollments = await prisma.enrollment.findMany({
    where: { sessionId: term.sessionId, classId: { in: published.map((p) => p.classId) } },
    select: { id: true },
  });
  const tokens = enrollments.map(() => generateParentToken());
  await prisma.parentLink.createMany({
    data: enrollments.map((e, i) => ({ enrollmentId: e.id, termId: term.id, tokenHash: hashParentToken(tokens[i]) })),
  });
  process.stdout.write(tokens.join(","));
  await prisma.$disconnect();
})().catch((error) => { console.error(error.message); process.exit(1); });
'
