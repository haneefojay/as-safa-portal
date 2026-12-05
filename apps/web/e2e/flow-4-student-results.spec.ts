import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SEED_STUDENT_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';

const HEADERS = { 'X-Requested-With': 'asafa-web' };

type Setup = { admissionNumber: string; firstTermId: string; secondTermId: string };

/**
 * As the Super Admin, through the API: make sure the seeded JSS2 (complete, ready to publish)
 * is published for the active term, and find one of its students and the unpublished Second
 * Term. Leaves JSS2 published, which no other flow relies on either way.
 */
async function publishJss2(request: APIRequestContext, studentIndex: number): Promise<Setup> {
  const login = await request.post('/api/v1/auth/login', {
    headers: HEADERS,
    data: { loginId: SUPERADMIN_LOGIN_ID, password: E2E_SUPERADMIN_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  const get = async <T>(path: string): Promise<T> => {
    const response = await request.get(`/api/v1${path}`, { headers: HEADERS });
    expect(response.ok(), path).toBe(true);
    return (await response.json()) as T;
  };

  const context = await get<{ activeTerm: { id: string; sessionId: string } | null }>(
    '/academic-context',
  );
  const firstTermId = context.activeTerm?.id;
  expect(firstTermId, 'the seed activates First Term').toBeDefined();
  const sessions = await get<{
    items: { id: string; terms: { id: string; number: number }[] }[];
  }>('/sessions?pageSize=100');
  const session = sessions.items.find((s) => s.id === context.activeTerm?.sessionId);
  const secondTermId = session?.terms.find((t) => t.number === 2)?.id;
  expect(secondTermId).toBeDefined();

  const classes = await get<{ items: { id: string; name: string }[] }>('/classes?pageSize=100');
  const jss2 = classes.items.find((c) => c.name === 'JSS2');
  expect(jss2).toBeDefined();
  const base = `/classes/${jss2?.id}/terms/${firstTermId}`;

  if ((await get<{ status: string }>(`${base}/publication`)).status !== 'PUBLISHED') {
    // The other project may publish at the same moment; either way it ends up published.
    // notifyParents: false, so this test never texts anyone once BE-6 sends SMS.
    const published = await request.post(`/api/v1${base}/publish`, {
      headers: { ...HEADERS, 'Idempotency-Key': randomUUID() },
      data: { notifyParents: false },
    });
    expect([200, 409], await published.text()).toContain(published.status());
  }
  expect((await get<{ status: string }>(`${base}/publication`)).status).toBe('PUBLISHED');

  const review = await get<{ students: { admissionNumber: string }[] }>(`${base}/review`);
  const student = review.students[studentIndex];
  expect(student).toBeDefined();
  await request.post('/api/v1/auth/logout', { headers: HEADERS });
  return {
    admissionNumber: student?.admissionNumber ?? '',
    firstTermId: firstTermId ?? '',
    secondTermId: secondTermId ?? '',
  };
}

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
  const { admissionNumber, firstTermId, secondTermId } = await publishJss2(
    request,
    desktop ? 1 : 0,
  );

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
