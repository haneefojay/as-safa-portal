import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';
import { fixErrorRows, studentsWithErrors } from './import-fixtures';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const BATCH_URL = /\/admin\/imports\/[0-9a-f-]{36}$/;

async function upload(page: Page, name: string, buffer: Buffer) {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: XLSX, buffer });
  await expect(page).toHaveURL(BATCH_URL);
}

async function downloadFrom(
  page: Page,
  buttonName: string,
): Promise<{ name: string; body: Buffer }> {
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: buttonName }).click();
  const download = await downloading;
  const path = await download.path();
  return { name: download.suggestedFilename(), body: await readFile(path) };
}

/**
 * Flow 5 (testing strategy, FE-3 exit criterion): an Admin imports a spreadsheet with errors,
 * imports the valid rows, downloads the login details once (a second attempt is refused), then
 * fixes the rows with errors and imports them. Runs on the phone and desktop projects.
 */
test('Admin imports students, downloads login details once, then imports the fixed rows', async ({
  page,
}, testInfo) => {
  test.slow(); // Two imports, each hashing new passwords.
  const stamp = `${Date.now().toString(36)}${testInfo.project.name === 'phone' ? 'P' : 'D'}`;

  await page.goto('/login');
  await page.getByLabel('Login ID').fill(SUPERADMIN_LOGIN_ID);
  await page.getByLabel('Password').fill(E2E_SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  // Step 1: upload.
  await page.goto('/admin/imports');
  await page.getByRole('link', { name: 'Import students' }).first().click();
  await expect(page).toHaveURL(/\/admin\/imports\/new\?type=students$/);
  await upload(page, `JSS1 list ${stamp}.xlsx`, await studentsWithErrors(stamp));
  const batchUrl = page.url();

  // Step 2: review. Every problem names its column.
  await expect(page.getByRole('button', { name: /^To create\s*3/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Have errors\s*2/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Duplicates\s*1/ })).toBeVisible();
  await page.getByRole('button', { name: /^Have errors\s*2/ }).click();
  await expect(page).toHaveURL(/status=invalid/);
  // Rows are cards on a phone and a table on desktop; check whichever is showing.
  await expect(page.getByText(/^Parent phone: /).filter({ visible: true })).toBeVisible();
  await expect(
    page.getByText(/^Class: No class named "JSS 9"/).filter({ visible: true }),
  ).toBeVisible();

  const errors = await downloadFrom(page, 'Download rows with errors');
  expect(errors.name).toMatch(/rows with errors\.xlsx$/);

  await page.getByRole('button', { name: 'Import 3 valid rows' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Import 3 students?' });
  await confirm.getByRole('button', { name: 'Import 3 rows' }).click();

  // Step 3: done. A second tab opened now will try to download after this one has.
  await expect(page.getByRole('heading', { name: 'Import saved' })).toBeVisible();
  const staleTab = await page.context().newPage();
  await staleTab.goto(batchUrl);
  await expect(
    staleTab.getByRole('button', { name: 'Download login details (one time only)' }),
  ).toBeVisible();

  const credentials = await downloadFrom(page, 'Download login details (one time only)');
  expect(credentials.name).toBe('login-details.zip');
  expect(credentials.body.subarray(0, 2).toString()).toBe('PK');
  await expect(page.getByText(/Downloaded at \d\d:\d\d on .+ by you\./)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Download login details (one time only)' }),
  ).toHaveCount(0);

  await staleTab.getByRole('button', { name: 'Download login details (one time only)' }).click();
  await expect(
    staleTab.getByRole('region', { name: 'Login details' }).getByRole('alert'),
  ).toContainText('already downloaded');
  await staleTab.close();

  // Fix the rows with errors and import them as a new upload.
  const fixed = await fixErrorRows(errors.body);
  expect(fixed.rows).toBe(2);
  await page.getByRole('link', { name: 'Upload corrected rows' }).click();
  await expect(page).toHaveURL(/\/admin\/imports\/new\?type=students$/);
  await upload(page, `JSS1 list ${stamp} - fixed.xlsx`, fixed.file);
  await expect(page.getByRole('button', { name: /^To create\s*2/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Have errors\s*0/ })).toBeVisible();
  await page.getByRole('button', { name: 'Import 2 valid rows' }).click();
  await page
    .getByRole('alertdialog', { name: 'Import 2 students?' })
    .getByRole('button', { name: 'Import 2 rows' })
    .click();
  await expect(page.getByRole('heading', { name: 'Import saved' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Download login details (one time only)' }),
  ).toBeVisible();

  // All five are now students.
  await page.goto(`/admin/students?q=${encodeURIComponent(`I5/${stamp}/`)}`);
  await expect(page.getByText('1–5 of 5 students')).toBeVisible();
});
