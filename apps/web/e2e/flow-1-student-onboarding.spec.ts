import { expect, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';

/**
 * Flow 1 (testing strategy, FE-1 exit criterion): an Admin adds a student and notes the one-time
 * password; the student logs in with it, must choose their own, and reaches their home page.
 * Runs on the phone and desktop projects, each with its own student.
 */
test('Admin adds a student, who logs in and must change the password', async ({
  browser,
  page,
}, testInfo) => {
  const stamp = `${Date.now().toString(36)}${testInfo.project.name === 'phone' ? 'P' : 'D'}`;
  const admissionNumber = `E2E/${stamp}`.toUpperCase();
  const firstName = 'Zainab';

  // Admin logs in.
  await page.goto('/login');
  await page.getByLabel('Login ID').fill(SUPERADMIN_LOGIN_ID);
  await page.getByLabel('Password').fill(E2E_SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  // Admin adds the student.
  await page.goto('/admin/students/new');
  await page.getByLabel('First name').fill(firstName);
  await page.getByLabel('Surname').fill('Okonkwo');
  await page.getByLabel('Date of birth').fill('14/03/2013');
  await page.getByLabel('Admission Number').fill(admissionNumber);
  await page.getByLabel('Student ID').fill(`STU-${stamp}`);
  await page.getByLabel('Class', { exact: true }).click();
  await page.getByRole('option', { name: 'JSS1', exact: true }).click();
  await page.getByLabel("Parent's phone number").fill('0803 123 4567');
  await page.getByLabel('State of origin').click();
  await page.getByPlaceholder('Search states').fill('Ogun');
  await page.getByRole('option', { name: 'Ogun', exact: true }).click();
  await page.getByLabel('Home address').fill('12 Igbesa Road, Agbara');
  await page.getByRole('button', { name: 'Add student' }).click();

  // The one-time password, shown once. Named: the state picker's popover is also a dialog while
  // its close animation runs.
  const dialog = page.getByRole('dialog', { name: /^Password for / });
  await expect(dialog).toContainText(admissionNumber);
  const temporaryPassword = (await dialog.locator('output').textContent())?.trim() ?? '';
  expect(temporaryPassword).toMatch(/^\S{6}$/);
  await dialog.getByRole('button', { name: 'I have noted it' }).click();
  await expect(dialog).toBeHidden();

  // The student, on their own device.
  const studentContext = await browser.newContext({ ...testInfo.project.use });
  const student = await studentContext.newPage();
  await student.goto('/login');
  await student.getByLabel('Login ID').fill(admissionNumber.toLowerCase());
  await student.getByLabel('Password').fill(temporaryPassword);
  await student.getByRole('button', { name: 'Log in' }).click();

  // Forced to choose a password before anything else.
  await expect(student).toHaveURL(/\/change-password/);
  await expect(student.getByRole('heading', { name: 'Choose your password' })).toBeVisible();
  await student.goto('/student');
  await expect(student).toHaveURL(/\/change-password/);

  const newPassword = 'Igbesa-Road-2013';
  await student.getByLabel('Current password').fill(temporaryPassword);
  await student.getByLabel('New password', { exact: true }).fill(newPassword);
  await student.getByLabel('Type the new password again').fill(newPassword);
  await student.getByRole('button', { name: 'Change password' }).click();

  await expect(student).toHaveURL(/\/student$/);
  await expect(student.getByRole('heading', { name: `Welcome, ${firstName}` })).toBeVisible();
  await expect(student.getByText('Password changed.')).toBeVisible();
  await expect(student.getByText(admissionNumber)).toBeVisible();

  await studentContext.close();
});
