import path from 'node:path';
import { type Page, expect, test } from '@playwright/test';
import {
  E2E_SUPERADMIN_PASSWORD,
  PRIMARY_4_TEACHER,
  SEED_TEACHER_PASSWORD,
  SUPERADMIN_LOGIN_ID,
} from './credentials';
import { HEADERS, apiAsSuperAdmin, publishJss2 } from './jss2';
import { scoreSheetLink } from './teacher';

/**
 * FE-9.4: the screenshots in docs/handover/admin-guide.md and teacher-guide.md, from the seed
 * data (made-up students and teachers, never real ones). Not part of the normal run:
 *
 *   GUIDE_SCREENSHOTS=1 pnpm exec playwright test e2e/guide-screenshots.spec.ts --project desktop
 *
 * The phone shots set their own 360 px viewport, so one project is enough.
 */
test.skip(!process.env.GUIDE_SCREENSHOTS, 'Set GUIDE_SCREENSHOTS=1 to capture the guide images.');
test.describe.configure({ mode: 'serial', timeout: 240_000 });

const OUT = path.resolve(__dirname, '../../../docs/handover/images');
const PHONE = { width: 360, height: 760 };
const DESKTOP = { width: 1280, height: 800 };

async function shot(page: Page, name: string, options: { fullPage?: boolean } = {}) {
  await page.waitForLoadState('networkidle');
  // From the top of the page, with no caret or hover state in the pictures.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: path.join(OUT, `${name}.jpg`),
    type: 'jpeg',
    quality: 80,
    fullPage: options.fullPage ?? false,
    animations: 'disabled',
    caret: 'hide',
  });
}

async function logIn(page: Page, loginId: string, password: string, landing: RegExp) {
  await page.goto('/login');
  await page.getByLabel('Login ID').fill(loginId);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(landing);
}

test('Admin guide screenshots', async ({ browser, request }) => {
  const { classId, student } = await publishJss2(request, 0);
  const get = await apiAsSuperAdmin(request);
  const classes = await get<{ items: { id: string; name: string }[] }>('/classes?pageSize=100');
  const ss1 = classes.items.find((c) => c.name.startsWith('SS1'));
  await request.post('/api/v1/auth/logout', { headers: HEADERS });

  const context = await browser.newContext({ viewport: DESKTOP });
  const page = await context.newPage();

  await page.goto('/login');
  await shot(page, 'login-desktop');
  await logIn(page, SUPERADMIN_LOGIN_ID, E2E_SUPERADMIN_PASSWORD, /\/admin$/);
  await shot(page, 'admin-home');

  await page.goto('/admin/students');
  await shot(page, 'admin-students');
  await page.goto('/admin/students/new');
  await shot(page, 'admin-student-new');
  await page.goto('/admin/imports/new');
  await shot(page, 'admin-import');
  await page.goto('/admin/academics/classes');
  await shot(page, 'admin-classes');
  if (ss1) {
    await page.goto(`/admin/academics/classes/${ss1.id}?tab=selection`);
    await expect(page.getByText('How subject selection works')).toBeVisible();
    await page.getByText('How subject selection works').click();
    await shot(page, 'admin-subject-selection');
  }
  await page.goto('/admin/academics/assignments');
  await shot(page, 'admin-assignments');

  await page.goto('/admin/results');
  await shot(page, 'admin-results');
  await page.goto(`/admin/results/${classId}`);
  await page.getByText('How publishing works').click();
  await shot(page, 'admin-class-results');
  await page.getByRole('button', { name: 'Unpublish results' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'admin-unpublish-dialog');
  await page.keyboard.press('Escape');
  await page.goto(`/admin/results/${classId}/students/${student.enrollmentId}`);
  await shot(page, 'admin-report-card');
  await page.goto(`/admin/results/${classId}/broadsheet`);
  await shot(page, 'admin-broadsheet');

  await page.goto('/admin/sms');
  await shot(page, 'admin-sms-log');
  await page.goto('/admin/announcements/new');
  await shot(page, 'admin-announcement-new');
  await page.goto('/admin/news');
  await shot(page, 'admin-news');
  await page.goto('/admin/enquiries');
  await shot(page, 'admin-enquiries');
  await page.goto('/admin/settings');
  await shot(page, 'admin-settings');
  await context.close();
});

test('Teacher guide screenshots', async ({ browser }) => {
  test.skip(!SEED_TEACHER_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a teacher.');
  // Phone first: that is how most teachers will enter scores.
  const phone = await browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await phone.newPage();
  await page.goto('/login');
  await shot(page, 'teacher-login-phone');
  await logIn(page, PRIMARY_4_TEACHER, SEED_TEACHER_PASSWORD ?? '', /\/teacher$/);
  await shot(page, 'teacher-home-phone');

  await page.goto('/teacher/classes');
  await shot(page, 'teacher-classes-phone');
  const sheet = await scoreSheetLink(page, 'Primary 4', 'Mathematics');
  await shot(page, 'teacher-class-phone');
  const href = (await sheet.getAttribute('href')) ?? '/teacher';
  await page.goto(href);
  await expect(page.getByLabel('Test 1 (out of 20)')).toBeVisible();
  await shot(page, 'teacher-scores-phone');
  await page.getByText('How score entry works').click();
  await shot(page, 'teacher-scores-help-phone');

  const classId = href.split('/')[3];
  await page.goto(`/teacher/comments/${classId}`);
  await shot(page, 'teacher-comments-phone');
  await page.goto(`/teacher/conduct/${classId}`);
  await shot(page, 'teacher-conduct-phone');
  await page.goto('/teacher/profile');
  await shot(page, 'teacher-profile-phone');
  await phone.close();

  // The same sheet on a computer: the grid.
  const desktop = await browser.newContext({ viewport: DESKTOP });
  const big = await desktop.newPage();
  await logIn(big, PRIMARY_4_TEACHER, SEED_TEACHER_PASSWORD ?? '', /\/teacher$/);
  await big.goto(href);
  await expect(big.locator('input[data-row="0"][data-col="0"]')).toBeVisible();
  await shot(big, 'teacher-scores-desktop');
  await desktop.close();
});
