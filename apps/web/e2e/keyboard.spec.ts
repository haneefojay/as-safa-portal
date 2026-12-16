import { type Page, expect, test } from '@playwright/test';
import {
  E2E_SUPERADMIN_PASSWORD,
  PRIMARY_4_TEACHER,
  SEED_TEACHER_PASSWORD,
  SUPERADMIN_LOGIN_ID,
} from './credentials';
import { publishJss2 } from './jss2';

/**
 * FE-9.1: login, score entry and publishing with the keyboard alone (no clicks), and the focus
 * ring visible on everything that takes focus on the way.
 */

/** The focused element shows the focus ring (globals.css) or another visible change. */
async function expectVisibleFocus(page: Page) {
  const focus = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const style = getComputedStyle(el);
    return {
      what: `${el.tagName.toLowerCase()} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? ''}`,
      outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
      shadow: style.boxShadow !== 'none',
    };
  });
  expect(focus, 'something has focus').not.toBeNull();
  expect(focus?.outline || focus?.shadow, `focus is visible on ${focus?.what}`).toBe(true);
}

/**
 * Presses Tab (checking the focus ring each time) until `target` has focus. Past the last element
 * (the phone tab bar) focus leaves the page once, as it would into the browser's own controls,
 * then starts again at the top: `wrap` allows that one step.
 */
async function tabTo(
  page: Page,
  target: ReturnType<Page['locator']>,
  max = 40,
  { wrap = false } = {},
) {
  let wrapped = false;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (wrap && !wrapped && (await page.evaluate(() => document.activeElement === document.body))) {
      wrapped = true;
      continue;
    }
    await expectVisibleFocus(page);
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function logInWithKeyboard(page: Page, loginId: string, password: string) {
  await page.goto('/login');
  await tabTo(page, page.getByLabel('Login ID'));
  await page.keyboard.type(loginId);
  await tabTo(page, page.getByLabel('Password'));
  await page.keyboard.type(password);
  await page.keyboard.press('Enter');
}

test('An Admin logs in with the keyboard alone', async ({ page }) => {
  await logInWithKeyboard(page, SUPERADMIN_LOGIN_ID, E2E_SUPERADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);
  // The skip link (or the first control) comes first, then the navigation.
  await page.keyboard.press('Tab');
  await expectVisibleFocus(page);
});

test('A teacher moves around a score sheet with the keyboard alone', async ({ page }, testInfo) => {
  test.skip(!SEED_TEACHER_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a teacher.');
  await logInWithKeyboard(page, PRIMARY_4_TEACHER, SEED_TEACHER_PASSWORD ?? '');
  await expect(page).toHaveURL(/\/teacher$/);

  // Classes tab, the class card, then the subject: all with Tab and Enter.
  await tabTo(page, page.getByRole('link', { name: 'Classes', exact: true }), 30);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/teacher\/classes$/);
  await tabTo(page, page.getByRole('link', { name: 'Primary 4', exact: true }), 30, {
    wrap: true,
  });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/teacher\/classes\/[^/]+$/);
  const subject = page.getByRole('link', { name: 'Mathematics', exact: true });
  await tabTo(page, subject, 60);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/teacher\/scores\/[^/]+\/[^/]+/);
  await expect(page.getByRole('heading', { name: 'Mathematics' })).toBeVisible();

  // Nothing is typed: the sheet is only moved around, so the seeded scores stay as they are.
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement | null;
      return { row: el?.dataset.row ?? null, col: el?.dataset.col ?? null };
    });
  if (testInfo.project.name === 'phone') {
    // One student per card: Enter moves Test 1 → Test 2 → Exam.
    await tabTo(page, page.getByLabel('Test 1 (out of 20)'), 60);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Test 2 (out of 20)')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Exam (out of 60)')).toBeFocused();
    await expectVisibleFocus(page);
  } else {
    // The grid: Enter across the row, arrow keys between rows.
    await tabTo(page, page.locator('input[data-row="0"][data-col="0"]'), 60);
    await page.keyboard.press('Enter');
    expect(await focused()).toEqual({ row: '0', col: '1' });
    await page.keyboard.press('ArrowDown');
    expect(await focused()).toEqual({ row: '1', col: '1' });
    await page.keyboard.press('ArrowUp');
    expect(await focused()).toEqual({ row: '0', col: '1' });
    await expectVisibleFocus(page);
  }
});

test('An Admin works the publish dialogs with the keyboard alone', async ({ page, request }) => {
  // JSS2 stays published for the other flows: the dialog is opened, filled and cancelled.
  const { classId } = await publishJss2(request, 0);
  await logInWithKeyboard(page, SUPERADMIN_LOGIN_ID, E2E_SUPERADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto(`/admin/results/${classId}`);

  const trigger = page.getByRole('button', { name: 'Unpublish results' });
  await tabTo(page, trigger, 80);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();

  // Focus is inside the dialog and stays there.
  await tabTo(page, dialog.getByLabel('Reason'));
  await page.keyboard.type('Checking the keyboard only');
  const confirm = dialog.getByRole('button', { name: 'Unpublish results' });
  await tabTo(page, confirm);
  await expect(confirm).toBeEnabled();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
      'Tab stays in the dialog',
    ).toBe(true);
  }

  // Escape cancels, and focus goes back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.getByText('Published', { exact: false }).first()).toBeVisible();
});
