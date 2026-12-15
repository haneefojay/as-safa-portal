import { type Page, expect, test } from '@playwright/test';
import {
  E2E_SUPERADMIN_PASSWORD,
  PRIMARY_4_TEACHER,
  SEED_TEACHER_PASSWORD,
  SUPERADMIN_LOGIN_ID,
} from './credentials';

const HEADERS = { 'X-Requested-With': 'asafa-web' };

/** A Primary 4 subject the seed leaves empty, one per project so they can run in parallel. */
const SUBJECT = { phone: 'Yoruba', desktop: 'Creative Arts' } as const;

async function openSubject(page: Page, subject: string) {
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Primary 4' })
    .getByRole('link', { name: subject, exact: true })
    .click();
  await expect(page).toHaveURL(/\/teacher\/scores\/[^/]+\/[^/]+/);
  await expect(page.getByRole('heading', { name: subject })).toBeVisible();
}

/**
 * Flow 2 (testing strategy, FE-4 exit criterion): a teacher enters scores for one subject on a
 * phone and on a desktop, including an absence, sees them saved, and finds them there after a
 * reload. A class they do not teach is "not found". The scores change on every run (they come
 * from the time), so a save always happens and the test can run again on the same data.
 */
test('A teacher enters scores, which save as they type and survive a reload', async ({
  page,
  request,
}, testInfo) => {
  test.skip(!SEED_TEACHER_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a teacher.');
  const project = testInfo.project.name === 'phone' ? 'phone' : 'desktop';
  const subject = SUBJECT[project];
  const exam = String(10 + (Date.now() % 50));

  await page.goto('/login');
  await page.getByLabel('Login ID').fill(PRIMARY_4_TEACHER);
  await page.getByLabel('Password').fill(SEED_TEACHER_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/teacher$/);
  await openSubject(page, subject);

  if (project === 'phone') {
    // One student per card: Test 1, then Test 2 marked absent, then the exam.
    await page.getByLabel('Test 1 (out of 20)').fill('14');
    // ABS is a toggle: switch it off first if an earlier run left it on, then on.
    const absent = page.getByRole('button', { name: 'Test 2 ABS (absent)' });
    if ((await absent.getAttribute('aria-pressed')) === 'true') await absent.click();
    await expect(absent).toHaveAttribute('aria-pressed', 'false');
    await absent.click();
    await expect(absent).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('Exam (out of 60)').fill(exam);
  } else {
    // The grid: type across the row, Enter moves to the next cell.
    const first = page.locator('input[data-row="0"][data-col="0"]');
    await first.click();
    await page.keyboard.type('14');
    await page.keyboard.press('Enter');
    await page.keyboard.type('abs');
    await page.keyboard.press('Enter');
    await page.keyboard.type(exam);
    await page.keyboard.press('Enter');
    // An out-of-range score is flagged and not saved.
    await page.keyboard.type('25');
    await expect(page.getByText('max 20')).toBeVisible();
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
  }
  await expect(page.getByText(/^Saved \d{2}:\d{2}$/)).toBeVisible({ timeout: 15_000 });

  await page.reload();
  if (project === 'phone') {
    await expect(page.getByLabel('Test 1 (out of 20)')).toHaveValue('14');
    await expect(page.getByLabel('Exam (out of 60)')).toHaveValue(exam);
    await expect(page.getByRole('button', { name: 'Test 2 ABS (absent)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  } else {
    await expect(page.locator('input[data-row="0"][data-col="0"]')).toHaveValue('14');
    await expect(page.locator('input[data-row="0"][data-col="1"]')).toHaveValue('ABS');
    await expect(page.locator('input[data-row="0"][data-col="2"]')).toHaveValue(exam);
  }

  // JSS2 is not this teacher's class: its score sheet does not exist for them.
  const admin = await request.post('/api/v1/auth/login', {
    headers: HEADERS,
    data: { loginId: SUPERADMIN_LOGIN_ID, password: E2E_SUPERADMIN_PASSWORD },
  });
  expect(admin.ok()).toBe(true);
  const classes = (await (await request.get('/api/v1/classes', { headers: HEADERS })).json()) as {
    items: { id: string; name: string }[];
  };
  const jss2 = classes.items.find((c) => c.name === 'JSS2');
  expect(jss2).toBeDefined();
  const subjectId = new URL(page.url()).pathname.split('/').at(-1);
  await page.goto(`/teacher/scores/${jss2?.id}/${subjectId}`);
  await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible();
});
