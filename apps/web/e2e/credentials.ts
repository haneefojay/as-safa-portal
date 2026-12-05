/** The seeded Super Admin (apps/api/src/scripts/seed.ts). */
export const SUPERADMIN_LOGIN_ID = 'superadmin';

/** What global-setup changes the seed password to. Test-only, never a real account. */
export const E2E_SUPERADMIN_PASSWORD =
  process.env.E2E_SUPERADMIN_PASSWORD ?? 'Playwright-Super-Admin-2026';

/** Seeded teachers share the seed password (apps/api/src/scripts/seed-school.ts). */
export const SEED_TEACHER_PASSWORD = process.env.SEED_SUPERADMIN_PASSWORD;

/** Class teacher of Primary 3 and 4, teaching all their subjects (seed-school.ts). */
export const PRIMARY_4_TEACHER = 'ASA-T011';

/** Seeded students share the seed password too; their login ID is the Admission Number. */
export const SEED_STUDENT_PASSWORD = process.env.SEED_SUPERADMIN_PASSWORD;
