import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';
import { HEADERS, apiAsSuperAdmin, publishJss2 } from './jss2';
import { linkToken, OUTBOX_FILE, readOutbox, waitForText } from './outbox';

/**
 * Flow 3 (testing strategy, FE-6): results published with parent texts; the Admin sees the
 * texts on the class page and in the SMS log, then resends one student's link; the parent opens
 * it on a phone with JavaScript off and sees only their child's results; the replaced link no
 * longer works. Needs the worker running with the Fake provider writing FAKE_SMS_OUTBOX_FILE
 * (the `playwright` job in CI does this).
 */
test('Publish texts parents, and a parent opens the link without JavaScript', async ({
  browser,
  page,
  request,
}, testInfo) => {
  test.skip(!OUTBOX_FILE, 'FAKE_SMS_OUTBOX_FILE is needed to read the texted link.');
  const desktop = testInfo.project.name === 'desktop';
  // Students 2 and 3: flow 4 uses 0 and 1, and the projects run in parallel.
  const { classId, firstTermId, student } = await publishJss2(request, desktop ? 3 : 2);
  const childName = new RegExp(`${student.firstName}.*${student.lastName}`);
  const isTheirs = (line: { message: string }) =>
    line.message.startsWith(`${student.firstName}'s `) && /\/r\/[0-9A-Za-z]{22}/.test(line.message);

  // The Admin sees the parent texts for the class.
  await page.goto('/login');
  await page.getByLabel('Login ID').fill(SUPERADMIN_LOGIN_ID);
  await page.getByLabel('Password').fill(E2E_SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto(`/admin/results/${classId}`);
  const texts = page.locator('#parent-texts');
  await expect(texts.getByText('Parent texts')).toBeVisible();
  await texts.getByRole('link', { name: 'Open these texts in the SMS log' }).click();
  await expect(page).toHaveURL(/\/admin\/sms\?kind=RESULTS_LINK&sourceId=/);
  await expect(page.getByText('One class’s results texts')).toBeVisible();
  await expect(
    page
      .getByText(/Results link for/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  // Phones are masked and no link is shown anywhere in the log.
  await expect(page.locator('body')).not.toContainText(/\/r\/[0-9A-Za-z]{22}/);
  await expect(page.locator('body')).not.toContainText(/0\d{3} \d{3} \d{4}/);

  // The Admin resends this student's link from their report card.
  const before = (await readOutbox()).length;
  await page.goto(`/admin/results/${classId}/students/${student.enrollmentId}`);
  await page.getByRole('button', { name: 'Resend results link' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('The old link stops working');
  await dialog.getByRole('button', { name: 'Send new link' }).click();
  await expect(page.getByText(/New results link sent to 0\d{3} \*\*\* \*\d{3}\./)).toBeVisible();
  const first = linkToken((await waitForText(before, isTheirs)).message);

  // The parent, on a phone with JavaScript off.
  const parent = await browser.newContext({ ...testInfo.project.use, javaScriptEnabled: false });
  const phone = await parent.newPage();
  const response = await phone.goto(`/r/${first}`);
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  expect(headers['referrer-policy']).toBe('no-referrer');
  expect(headers['x-robots-tag']).toMatch(/noindex/);
  expect(headers['cache-control']).toMatch(/no-store/);
  await expect(phone.getByRole('heading', { level: 1 })).toHaveText(childName);
  await expect(phone.getByRole('heading', { level: 1 })).toContainText('First Term results');
  await expect(phone.getByRole('link', { name: 'Download PDF' })).toHaveAttribute(
    'href',
    `/api/v1/public/results/${first}/pdf`,
  );

  // Another resend replaces that link: the parent's old one now shows the generic page.
  const again = (await readOutbox()).length;
  await apiAsSuperAdmin(request);
  const resent = await request.post(
    `/api/v1/enrollments/${student.enrollmentId}/terms/${firstTermId}/parent-link/resend`,
    { headers: { ...HEADERS, 'Idempotency-Key': randomUUID() } },
  );
  expect(resent.ok(), await resent.text()).toBe(true);
  const second = linkToken((await waitForText(again, isTheirs)).message);
  expect(second).not.toBe(first);

  await phone.goto(`/r/${first}`);
  await expect(
    phone.getByRole('heading', {
      name: 'This link is not valid or the results are not available.',
    }),
  ).toBeVisible();
  await expect(phone.locator('body')).not.toContainText(student.lastName);
  await phone.goto(`/r/${second}`);
  await expect(phone.getByRole('heading', { level: 1 })).toHaveText(childName);
  await parent.close();
});
