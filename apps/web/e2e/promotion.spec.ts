import { expect, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';

/** A seeded class per project, so phone and desktop can run in parallel. */
const CLASS = { phone: 'Primary 1', desktop: 'Primary 2' } as const;
const NEXT = { phone: 'Primary 2', desktop: 'Primary 3' } as const;

/**
 * FE-7.1: an Admin marks a class as promoted, changes one student to Repeating, saves, and finds
 * the decisions after a reload. Recording decisions changes nothing else, so this can run on the
 * shared seed. Applying the rollover is left out on purpose: it closes every enrollment of the
 * session, which would break the other flows running against the same data.
 */
test('An Admin records promotion decisions for a class', async ({ page }, testInfo) => {
  const project = testInfo.project.name === 'phone' ? 'phone' : 'desktop';
  const className = CLASS[project];

  await page.goto('/login');
  await page.getByLabel('Login ID').fill(SUPERADMIN_LOGIN_ID);
  await page.getByLabel('Password').fill(E2E_SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto('/admin/promotion');
  await expect(page.getByRole('heading', { name: 'Promotion' })).toBeVisible();
  await page.getByRole('link', { name: className, exact: true }).first().click();
  await expect(page.getByRole('heading', { name: className })).toBeVisible();
  await expect(page.getByText('shown for reference only')).toBeVisible();

  // Mark all as promoted to the suggested class. An earlier run's decisions are replaced, which
  // the page confirms first.
  await expect(page.getByLabel('Mark all as promoted to')).toHaveText(NEXT[project]);
  await page.getByRole('button', { name: 'Mark all', exact: true }).click();
  const confirm = page.getByRole('alertdialog');
  const marked = page.getByText(/^Marked \d+ students? as promoted\.$/);
  await expect(confirm.or(marked).first()).toBeVisible();
  if (await confirm.isVisible()) {
    await confirm.getByRole('button', { name: 'Mark all as promoted' }).click();
  }
  await expect(marked).toBeVisible();
  const outcome = page.getByRole('combobox', { name: /^Outcome for / }).first();
  await expect(outcome).toHaveText('Promoted');

  // The first student repeats.
  const student = (await outcome.getAttribute('aria-label'))!.replace('Outcome for ', '');
  await outcome.click();
  await page.getByRole('option', { name: 'Repeating' }).click();
  await expect(page.getByRole('combobox', { name: `Next class for ${student}` })).toHaveText(
    className,
  );
  await page.getByRole('button', { name: 'Save decisions' }).click();
  await expect(page.getByText('Saved decisions for 1 student.')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('combobox', { name: `Outcome for ${student}` })).toHaveText(
    'Repeating',
  );

  // The class list shows it fully decided.
  await page.getByRole('link', { name: 'Promotion' }).first().click();
  await expect(
    page.getByRole('progressbar', { name: `Decisions recorded for ${className}` }).first(),
  ).toHaveAttribute('aria-valuenow', '100');
});
