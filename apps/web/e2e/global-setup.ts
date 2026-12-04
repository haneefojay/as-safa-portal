import { type FullConfig, request } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';

const HEADERS = { 'X-Requested-With': 'asafa-web' };

/**
 * The seeded Super Admin must change the seed password at first login (ADR-0005). Do that once,
 * to E2E_SUPERADMIN_PASSWORD, so every test can log in normally. Safe to run again: if that
 * password already works there is nothing to do. Needs the API, migrated and seeded, behind the
 * web app (CI: the `playwright` job; locally: `pnpm dev` stack with `pnpm db:seed`).
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  const api = await request.newContext({ baseURL, extraHTTPHeaders: HEADERS });
  try {
    const login = (password: string) =>
      api.post('/api/v1/auth/login', { data: { loginId: SUPERADMIN_LOGIN_ID, password } });

    if ((await login(E2E_SUPERADMIN_PASSWORD)).ok()) return;

    const seedPassword = process.env.SEED_SUPERADMIN_PASSWORD;
    if (!seedPassword) {
      throw new Error(
        'The Super Admin cannot log in with E2E_SUPERADMIN_PASSWORD, and SEED_SUPERADMIN_PASSWORD is not set.',
      );
    }
    const first = await login(seedPassword);
    if (!first.ok()) {
      throw new Error(
        `Super Admin login failed (${first.status()}). Is the API running, migrated and seeded?`,
      );
    }
    const changed = await api.post('/api/v1/auth/change-password', {
      data: {
        currentPassword: seedPassword,
        newPassword: E2E_SUPERADMIN_PASSWORD,
        confirmPassword: E2E_SUPERADMIN_PASSWORD,
      },
    });
    if (!changed.ok()) {
      throw new Error(`Could not set the Super Admin's e2e password (${changed.status()}).`);
    }
  } finally {
    await api.dispose();
  }
}
