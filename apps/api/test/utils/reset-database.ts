import { Prisma } from '../../src/generated/prisma/client';
import { type PrismaService } from '../../src/infra/prisma/prisma.service';

/** Empties every table except `_prisma_migrations`. Call in `beforeEach` of e2e files. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  // Names come from the catalog, not from user input; quoted as identifiers.
  const tables = rows.map(({ tablename }) => `"public"."${tablename.replace(/"/g, '""')}"`);
  await prisma.$executeRaw`TRUNCATE TABLE ${Prisma.raw(tables.join(', '))} RESTART IDENTITY CASCADE`;
}
