import { defineConfig, devices } from '@playwright/test';

// Serves the production build. Flow tests need the API behind it, migrated and seeded, with
// APP_ORIGIN=http://127.0.0.1:3100 and the web built with PROXY_API=true (see the `playwright`
// job in .github/workflows/ci.yml, which does exactly this).
const port = 3100;
const baseURL = `http://127.0.0.1:${port}`;
// Local cloud containers ship Chromium at a fixed path; CI installs Playwright's own.
const executablePath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL,
    trace: 'off',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 5'], viewport: { width: 360, height: 760 } } },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
