import { PrismaPg } from '@prisma/adapter-pg';
import { normaliseLoginId, Role } from '@asafa/shared';
import { PrismaClient } from '../generated/prisma/client';
import { hashPassword } from '../modules/auth/password-hashing';
import { seedGradeBands, seedResults, seedSignatures } from './seed-results';
import { seedSchool } from './seed-school';

/**
 * `pnpm db:seed`. One Super Admin (Login ID `superadmin`, password from
 * SEED_SUPERADMIN_PASSWORD, must change it at first login) and, from BE-2.5, realistic made-up
 * school data (seed-school.ts). Development only: seeded teachers and students log in with the
 * same password and are not asked to change it, so demos can start straight away.
 * Safe to run twice: existing rows are left alone.
 */
export const SEED_SUPERADMIN_LOGIN_ID = normaliseLoginId('superadmin');

async function main(): Promise<void> {
  try {
    process.loadEnvFile('../../.env');
  } catch {
    // No .env: rely on the environment.
  }
  const url = process.env.DATABASE_URL;
  const password = process.env.SEED_SUPERADMIN_PASSWORD;
  if (!url) throw new Error('DATABASE_URL is not set');
  if (!password || password.length < 8) {
    throw new Error('SEED_SUPERADMIN_PASSWORD must be set (at least 8 characters)');
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const passwordHash = await hashPassword(password);
    const existing = await prisma.user.findUnique({ where: { loginId: SEED_SUPERADMIN_LOGIN_ID } });
    if (existing) {
      process.stdout.write('Super Admin already exists.\n');
    } else {
      await prisma.user.create({
        data: {
          role: Role.SUPER_ADMIN,
          loginId: SEED_SUPERADMIN_LOGIN_ID,
          passwordHash,
          mustChangePassword: true,
          displayName: 'Super Admin',
        },
      });
      process.stdout.write(`Created Super Admin (Login ID: superadmin).\n`);
    }
    process.stdout.write(`${await seedSchool(prisma, passwordHash)}\n`);
    process.stdout.write(`${await seedGradeBands(prisma)}\n`);
    process.stdout.write(`${await seedResults(prisma)}\n`);
    process.stdout.write(`${await seedSignatures(prisma)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
