import { type Page, expect, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';

/**
 * BE-9.4 / ADR-0022: every page sends a Content-Security-Policy and the usual headers, and the
 * pages still work under it: no CSP violation is reported and the forms hydrate.
 */

/** Collects CSP violations and uncaught errors for the page's lifetime. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy|Refused to (load|execute|apply|connect)/i.test(message.text())) {
      problems.push(message.text());
    }
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

const COMMON = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

test('website pages: static policy, no violations', async ({ page }) => {
  const problems = watch(page);
  for (const path of ['/', '/about', '/admissions', '/news', '/contact']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    const headers = res?.headers() ?? {};
    expect(headers).toMatchObject(COMMON);
    expect(headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  }
  expect(problems).toEqual([]);
});

test('login and portal: a fresh nonce per request, no violations, forms work', async ({ page }) => {
  const problems = watch(page);
  const first = await page.goto('/login');
  const policy = first?.headers()['content-security-policy'] ?? '';
  expect(policy).toMatch(/script-src 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(first?.headers()).toMatchObject(COMMON);
  const second = await page.request.get('/login');
  expect(second.headers()['content-security-policy']).not.toBe(policy);

  // Logging in needs hydrated React: proof that Next.js's scripts carry the nonce.
  await page.getByLabel('Login ID').fill(SUPERADMIN_LOGIN_ID);
  await page.getByLabel('Password').fill(E2E_SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  for (const path of ['/admin/students', '/admin/results', '/admin/settings']) {
    const res = await page.goto(path);
    expect(res?.headers()['content-security-policy'], path).toContain("'strict-dynamic'");
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  // Client-side navigation and data fetching still work.
  await page.getByRole('tab', { name: 'Grading' }).click();
  await expect(page).toHaveURL(/tab=grading/);
  expect(problems).toEqual([]);
});

test('parent page: nonce policy plus the private headers', async ({ page }) => {
  const res = await page.goto('/r/AAAAAAAAAAAAAAAAAAAAAA');
  const headers = res?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("'strict-dynamic'");
  expect(headers['referrer-policy']).toBe('no-referrer');
  expect(headers['x-robots-tag']).toBe('noindex, nofollow');
  expect(headers['cache-control']).toContain('no-store');
});
