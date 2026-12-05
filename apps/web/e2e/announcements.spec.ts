import { expect, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';
import { OUTBOX_FILE } from './outbox';

/**
 * FE-6.3: an Admin writes an announcement, reviews its cost, sends it, and finds it in the
 * history. With the worker running (CI), the texts go out through the Fake provider and the
 * counts reach "sent".
 */
test('Admin sends an announcement and sees it in the history', async ({ page }, testInfo) => {
  // Unique per run and project, so the duplicate check (10 minutes) never stops it.
  const message = `As-Safa Academy: test notice ${Date.now().toString(36)}${testInfo.project.name}. School closes at 1pm on Friday.`;

  await page.goto('/login');
  await page.getByLabel('Login ID').fill(SUPERADMIN_LOGIN_ID);
  await page.getByLabel('Password').fill(E2E_SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto('/admin/announcements/new');
  await page.getByRole('textbox', { name: 'Message' }).fill(message);
  await expect(page.getByText(/^about \d+ units?$/)).toBeVisible();

  await page.getByRole('button', { name: 'Review' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(message);
  const send = dialog.getByRole('button', { name: 'Send announcement' });
  await expect(send).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await send.click();

  const sent = page.getByText(/^Announcement sent to \d+ parents?$/);
  await expect(sent).toBeVisible();
  const parents = Number(/(\d+)/.exec((await sent.textContent()) ?? '')?.[1]);
  expect(parents).toBeGreaterThan(0);
  if (OUTBOX_FILE) {
    await expect(page.getByText(new RegExp(`^Texts: ${parents} sent\\.`))).toBeVisible({
      timeout: 20_000,
    });
  }

  await page.getByRole('link', { name: 'All announcements' }).click();
  await expect(page).toHaveURL(/\/admin\/announcements$/);
  const item = page.getByRole('article').filter({ hasText: message });
  await expect(item).toBeVisible();
  await expect(item).toContainText(`${parents} ${parents === 1 ? 'parent' : 'parents'}`);
  await expect(item.getByRole('link', { name: 'See texts' })).toHaveAttribute(
    'href',
    /\/admin\/sms\?kind=ANNOUNCEMENT&sourceId=/,
  );
});
