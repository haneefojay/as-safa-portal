import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { SEED_STUDENT_PASSWORD } from './credentials';
import { publishJss2 } from './jss2';

/**
 * Flow 4 (testing strategy, FE-5.2): a student opens their published report card, downloads
 * their own PDF, and typing another term's id into the URL shows "not published yet", not an
 * error. On desktop the card also prints on a single A4 page (FE-5 exit criterion).
 */
test('A student opens and downloads their published report card', async ({
  page,
  request,
}, testInfo) => {
  test.skip(!SEED_STUDENT_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a student.');
  const desktop = testInfo.project.name === 'desktop';
  const { student, firstTermId, secondTermId } = await publishJss2(request, desktop ? 1 : 0);
  const { admissionNumber } = student;

  await page.goto('/login');
  await page.getByLabel('Login ID').fill(admissionNumber);
  await page.getByLabel('Password').fill(SEED_STUDENT_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/student$/);
  await expect(page.getByRole('link', { name: /First Term report card/ })).toBeVisible();

  await page.goto('/student/results');
  await expect(page.getByRole('heading', { name: 'My results' })).toBeVisible();
  await page.getByRole('link', { name: /First Term report card/ }).click();
  await expect(page).toHaveURL(`/student/results/${firstTermId}`);
  const card = page.getByRole('article', { name: /Report Card: First Term, 2026\/2027/ });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText('DRAFT');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/_First_Term_2026-2027\.pdf$/);
  const file = await readFile((await download.path()) ?? '');
  expect(file.subarray(0, 5).toString('latin1')).toBe('%PDF-');

  if (desktop) {
    await page.emulateMedia({ media: 'print' });
    const printed = (await page.pdf({ format: 'A4', preferCSSPageSize: true })).toString('latin1');
    expect(printed.match(/\/Type\s*\/Page(?!s)/g) ?? []).toHaveLength(1);
    await page.emulateMedia({ media: 'screen' });
  }

  // Editing the URL to a term that is not published shows the empty state.
  await page.goto(`/student/results/${secondTermId}`);
  await expect(page.getByText('These results are not published yet.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});
