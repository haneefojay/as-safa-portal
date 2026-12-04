/** The seeded Super Admin (apps/api/src/scripts/seed.ts). */
export const SUPERADMIN_LOGIN_ID = 'superadmin';

/** What global-setup changes the seed password to. Test-only, never a real account. */
export const E2E_SUPERADMIN_PASSWORD =
  process.env.E2E_SUPERADMIN_PASSWORD ?? 'Playwright-Super-Admin-2026';
