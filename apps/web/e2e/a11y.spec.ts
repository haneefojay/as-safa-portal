import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import {
  E2E_SUPERADMIN_PASSWORD,
  PRIMARY_4_TEACHER,
  SEED_STUDENT_PASSWORD,
  SEED_TEACHER_PASSWORD,
  SUPERADMIN_LOGIN_ID,
} from './credentials';
import { HEADERS, apiAsSuperAdmin, publishJss2 } from './jss2';
import { linkToken, OUTBOX_FILE, readOutbox, waitForText } from './outbox';
import { openScoreSheet, openTeacherClass } from './teacher';

/**
 * FE-9.1: axe (WCAG 2.2 A and AA rules) on the main pages of every role, at 360 px and at
 * desktop width. Serious and critical violations fail the test; moderate and minor ones are
 * listed in the report as annotations, but do not fail it.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoSeriousViolations(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const summary = (list: typeof violations) =>
    list
      .map(
        (v) =>
          `${v.impact} ${v.id}: ${v.help}\n${v.nodes
            .slice(0, 5)
            .map(
              (n) =>
                `    ${n.target.join(' ')}  ${n.html.slice(0, 160)}\n      ${n.failureSummary?.split('\n').slice(1, 2).join('') ?? ''}`,
            )
            .join('\n')}`,
      )
      .join('\n');
  const minor = violations.filter((v) => !serious.includes(v));
  // Listed in the report as annotations, for a look; they do not fail the test.
  if (minor.length > 0) {
    test
      .info()
      .annotations.push({ type: 'a11y (minor)', description: `${label}\n${summary(minor)}` });
  }
  expect.soft(serious, `${label}\n${summary(serious)}`).toEqual([]);
}

async function logIn(page: Page, loginId: string, password: string, landing: RegExp) {
  await page.goto('/login');
  await page.getByLabel('Login ID').fill(loginId);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(landing);
}

test('Website pages and login have no serious accessibility issues', async ({ page }) => {
  for (const path of ['/', '/about', '/academics', '/admissions', '/news', '/contact', '/login']) {
    await page.goto(path);
    await expectNoSeriousViolations(page, path);
  }
  // An unknown parent link: the generic page.
  await page.goto('/r/test');
  await expectNoSeriousViolations(page, '/r/ (not valid)');
});

test('Admin pages have no serious accessibility issues', async ({ page, request }) => {
  const { classId, student } = await publishJss2(request, 6);
  await logIn(page, SUPERADMIN_LOGIN_ID, E2E_SUPERADMIN_PASSWORD, /\/admin$/);
  const paths = [
    '/admin',
    '/admin/students',
    '/admin/teachers',
    '/admin/academics/classes',
    '/admin/academics/assignments',
    '/admin/imports/new',
    '/admin/results',
    `/admin/results/${classId}`,
    `/admin/results/${classId}/students/${student.enrollmentId}`,
    '/admin/sms',
    '/admin/news',
    '/admin/enquiries',
    '/admin/audit',
    '/admin/settings',
  ];
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }), path).toHaveCount(1);
    await expectNoSeriousViolations(page, path);
  }
  // A results dialog, open (JSS2 stays published: it is cancelled).
  await page.goto(`/admin/results/${classId}`);
  await page.getByRole('button', { name: 'Unpublish results' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expectNoSeriousViolations(page, `/admin/results/${classId} (dialog open)`);
  await page.keyboard.press('Escape');
});

test('Teacher pages have no serious accessibility issues', async ({ page }) => {
  test.skip(!SEED_TEACHER_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a teacher.');
  await logIn(page, PRIMARY_4_TEACHER, SEED_TEACHER_PASSWORD ?? '', /\/teacher$/);
  await expectNoSeriousViolations(page, '/teacher');

  await page.goto('/teacher/classes');
  await expectNoSeriousViolations(page, '/teacher/classes');
  await openTeacherClass(page, 'Primary 4');
  await expectNoSeriousViolations(page, 'class page');
  await openScoreSheet(page, 'Primary 4', 'Mathematics');
  await expectNoSeriousViolations(page, 'score entry');

  await page.goto('/teacher/profile');
  await expectNoSeriousViolations(page, '/teacher/profile');
  await page.goto('/change-password');
  await expectNoSeriousViolations(page, '/change-password');
});

test('Student and parent pages have no serious accessibility issues', async ({
  page,
  browser,
  request,
}, testInfo) => {
  test.skip(!SEED_STUDENT_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a student.');
  test.skip(!OUTBOX_FILE, 'FAKE_SMS_OUTBOX_FILE is needed to read a parent link.');
  // Students 4 and 5 of JSS2: flows 3 and 4 use 0 to 3, and resending would break their links.
  const index = testInfo.project.name === 'desktop' ? 5 : 4;
  const { firstTermId, student } = await publishJss2(request, index);

  await logIn(page, student.admissionNumber, SEED_STUDENT_PASSWORD ?? '', /\/student/);
  for (const path of ['/student', '/student/results', `/student/results/${firstTermId}`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }), path).toHaveCount(1);
    await expectNoSeriousViolations(page, path);
  }

  // The parent page, from a fresh link.
  const before = (await readOutbox()).length;
  await apiAsSuperAdmin(request);
  const resent = await request.post(
    `/api/v1/enrollments/${student.enrollmentId}/terms/${firstTermId}/parent-link/resend`,
    { headers: { ...HEADERS, 'Idempotency-Key': randomUUID() } },
  );
  expect(resent.ok(), await resent.text()).toBe(true);
  const token = linkToken(
    (
      await waitForText(
        before,
        (line) => line.message.startsWith(`${student.firstName}'s `) && /\/r\//.test(line.message),
      )
    ).message,
  );
  const parent = await browser.newContext(testInfo.project.use);
  const phone = await parent.newPage();
  await phone.goto(`/r/${token}`);
  await expect(phone.getByRole('heading', { level: 1 })).toContainText('First Term results');
  await expectNoSeriousViolations(phone, '/r/ (results)');
  await parent.close();
});
