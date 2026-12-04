import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { loadStarterCatalogue } from './starter-catalogue';

/**
 * `pnpm db:catalogue`: loads only the starter subjects and departments (starter-catalogue.ts).
 * Safe on production: no users, classes, students or class subjects are created.
 */
async function main(): Promise<void> {
  try {
    process.loadEnvFile('../../.env');
  } catch {
    // No .env: rely on the environment.
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const added = await loadStarterCatalogue(prisma);
    process.stdout.write(
      `Starter catalogue: ${added.subjects} subjects and ${added.departments} departments added (existing ones kept).\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `Catalogue failed: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
