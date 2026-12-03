import { defineConfig } from 'prisma/config';

// Prisma 7 does not read .env itself. Load the repo root .env when present (local dev);
// in CI and Docker the variables come from the environment.
try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env file: rely on the environment.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // `prisma generate` (build, typecheck) needs no database, so a missing URL is allowed
    // here; migrate commands then fail to connect with a clear error.
    url: process.env.DATABASE_URL ?? 'postgresql://missing-DATABASE_URL@localhost:5432/missing',
  },
});
