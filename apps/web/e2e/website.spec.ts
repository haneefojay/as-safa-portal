import { type Page, expect, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';

/**
 * FE-8: the public website, news published from the portal, and the admissions enquiry form.
 * Each project (phone, desktop) uses its own post title and family name, so they run in parallel.
 */

async function logIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Login ID').fill(SUPERADMIN_LOGIN_ID);
  await page.getByLabel('Password').fill(E2E_SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test('website pages load, with search engine files', async ({ page, request }) => {
  for (const [path, heading] of [
    ['/', /Islamic and modern education/],
    ['/about', 'About the school'],
    ['/academics', 'Academics'],
    ['/admissions', 'Admissions'],
    ['/news', 'News'],
    ['/contact', 'Contact the school'],
    ['/privacy', 'Privacy notice'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }

  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /r/');
  expect(robots).toContain('Disallow: /admin');
  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain('/admissions</loc>');
});

test('an Admin publishes news, it appears on the website, and unpublishing removes it', async ({
  page,
}, testInfo) => {
  const title = `Inter-house sports day ${Date.now().toString(36)} ${testInfo.project.name}`;
  await logIn(page);

  await page.goto('/admin/news/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Summary').fill('Red House won the relay and the tug of war.');
  if (testInfo.project.name === 'phone') {
    // On phones the preview is a tab; the text box is on the Write tab.
    await expect(page.getByRole('tab', { name: 'Write' })).toBeVisible();
  }
  await page
    .getByLabel('Post text')
    .fill('The **whole school** came out to cheer.\n\n- Relay\n- Tug of war');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/admin\/news\/[0-9a-f-]{36}$/);

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  const address = (await dialog.textContent())?.match(/\/news\/[a-z0-9-]+/)?.[0];
  expect(address).toBeTruthy();
  await dialog.getByRole('button', { name: 'Publish post' }).click();
  await expect(page.getByText('Published on the website.')).toBeVisible();

  // The API revalidates the pages on publish: no rebuild, no waiting for the timer.
  await page.goto(address!);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByText('whole school')).toBeVisible();
  await page.goto('/news');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: title })).toBeVisible();

  await page.goto('/admin/news');
  await page.getByRole('link', { name: title }).click();
  await page.getByRole('button', { name: 'Unpublish' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take off the website' }).click();
  await expect(page.getByText('Draft. Only Admins can see it.')).toBeVisible();

  const response = await page.goto(address!);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('a family sends an enquiry and the Admin sees it', async ({ page }, testInfo) => {
  const parentName = `Mrs Aisha Bello ${Date.now().toString(36)} ${testInfo.project.name}`;

  await page.goto('/admissions');
  await page.getByLabel('Your name').fill(parentName);
  await page.getByLabel('Phone number').fill('0803 123 4567');
  await page.getByLabel('Message').fill('Is there a place in Primary 3 for the Second Term?');
  await page.getByRole('button', { name: 'Send enquiry' }).click();
  await expect(page.getByText('Thank you. The school will contact you.')).toBeVisible();

  await logIn(page);
  await expect(page.getByText('New enquiries from the website')).toBeVisible();
  await page.goto('/admin/enquiries?status=NEW');
  const item = page.getByRole('article').filter({ hasText: parentName });
  await expect(item).toBeVisible();
  await expect(item.getByRole('link', { name: '0803 123 4567' })).toHaveAttribute(
    'href',
    'tel:+2348031234567',
  );

  await item.getByRole('combobox', { name: 'Status' }).click();
  await page.getByRole('option', { name: 'Contacted' }).click();
  await expect(page.getByText('Marked as contacted.')).toBeVisible();
});
