import { expect, test } from '@playwright/test';

test('home page loads', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('login page loads', async ({ page }) => {
  const response = await page.goto('/login');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('an unknown parent link shows the generic page and is not indexed', async ({ page }) => {
  const response = await page.goto('/r/test');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['x-robots-tag']).toMatch(/noindex/);
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(
    page.getByRole('heading', { name: 'This link is not valid or the results are not available.' }),
  ).toBeVisible();
});

test('portal pages redirect to login without a session', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
});

test('development pages are not in the production build', async ({ page }) => {
  const response = await page.goto('/dev/components');
  expect(response?.status()).toBe(404);
});
