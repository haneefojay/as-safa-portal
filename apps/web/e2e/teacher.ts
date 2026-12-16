import { type Page, expect } from '@playwright/test';

/** The Classes tab, then the class card: how a teacher reaches a class page. */
export async function openTeacherClass(page: Page, className: string): Promise<void> {
  await page.goto('/teacher/classes');
  await page.getByRole('link', { name: className, exact: true }).click();
  await expect(page).toHaveURL(/\/teacher\/classes\/[^/]+$/);
  await expect(page.getByRole('heading', { level: 1, name: className })).toBeVisible();
}

/** The score sheet link for a subject on the class page (Classes tab, class card, subject). */
export async function scoreSheetLink(page: Page, className: string, subject: string) {
  await openTeacherClass(page, className);
  return page.getByRole('link', { name: subject, exact: true });
}

/** Classes tab, class card, subject: opens the score sheet. */
export async function openScoreSheet(page: Page, className: string, subject: string) {
  await (await scoreSheetLink(page, className, subject)).click();
  await expect(page).toHaveURL(/\/teacher\/scores\/[^/]+\/[^/]+/);
  await expect(page.getByRole('heading', { name: subject })).toBeVisible();
}
