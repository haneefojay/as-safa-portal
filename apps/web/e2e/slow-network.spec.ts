import { type BrowserContext, type Page, expect, test } from '@playwright/test';
import { PRIMARY_4_TEACHER, SEED_TEACHER_PASSWORD } from './credentials';
import { publishJss2 } from './jss2';

/**
 * FE-9.2: login, score entry and the parent page on a throttled connection and CPU, roughly a
 * mid-range Android phone on a slow mobile network. Not a gate: it reports timings, which go in
 * the PR. Run on its own, phone project only:
 *
 *   SLOW_NETWORK=1 pnpm exec playwright test e2e/slow-network.spec.ts --project phone
 */
test.skip(!process.env.SLOW_NETWORK, 'Set SLOW_NETWORK=1 to run the throttled timings.');
test.describe.configure({ mode: 'serial' });

/** Chrome DevTools' "Slow 4G" preset and a 4× CPU slowdown. */
async function throttle(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 562.5,
    downloadThroughput: (1.4 * 1024 * 1024) / 8 / 1.1,
    uploadThroughput: (675 * 1024) / 8 / 1.1,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

/** Load timings of the current page from the browser's own performance entries. */
async function timings(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ fcp: number; lcp: number; load: number; jsKb: number }>((resolve) => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
        const js = performance
          .getEntriesByType('resource')
          .filter((e) => new URL(e.name).pathname.endsWith('.js'))
          .reduce((sum, e) => sum + (e as PerformanceResourceTiming).transferSize, 0);
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          resolve({
            fcp,
            lcp: entries[entries.length - 1]?.startTime ?? 0,
            load: nav.loadEventEnd,
            jsKb: js / 1024,
          });
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      }),
  );
}

function report(label: string, t: Awaited<ReturnType<typeof timings>>) {
  const line = `${label}: first paint ${(t.fcp / 1000).toFixed(1)} s, largest paint ${(t.lcp / 1000).toFixed(1)} s, load ${(t.load / 1000).toFixed(1)} s, ${t.jsKb.toFixed(0)} KB of JavaScript transferred`;
  test.info().annotations.push({ type: 'timing', description: line });
  process.stdout.write(`${line}\n`);
}

test('Login, cold cache', async ({ context, page }) => {
  await throttle(context, page);
  await page.goto('/login', { waitUntil: 'load' });
  await expect(page.getByLabel('Login ID')).toBeVisible();
  report('Login (cold)', await timings(page));
});

test('Score entry, as a teacher who has used the portal before', async ({ context, page }) => {
  test.skip(!SEED_TEACHER_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a teacher.');
  // Logged in and the JavaScript cached, as on a teacher's own phone; then throttled.
  await page.goto('/login');
  await page.getByLabel('Login ID').fill(PRIMARY_4_TEACHER);
  await page.getByLabel('Password').fill(SEED_TEACHER_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/teacher$/);
  const link = page
    .getByRole('listitem')
    .filter({ hasText: 'Primary 4' })
    .getByRole('link', { name: 'Mathematics', exact: true });
  const href = await link.getAttribute('href');
  await page.goto(href ?? '/teacher');
  await throttle(context, page);
  await page.goto(href ?? '/teacher', { waitUntil: 'load' });
  await expect(page.getByLabel(/Test 1/).first()).toBeVisible();
  report('Score entry (warm cache)', await timings(page));
});

test('Score entry, first visit on a new phone', async ({ context, page }) => {
  test.skip(!SEED_TEACHER_PASSWORD, 'SEED_SUPERADMIN_PASSWORD is needed to log in as a teacher.');
  // Logged in through the API (no page loaded yet), so nothing is cached; then throttled.
  const login = await context.request.post('/api/v1/auth/login', {
    headers: { 'X-Requested-With': 'asafa-web' },
    data: { loginId: PRIMARY_4_TEACHER, password: SEED_TEACHER_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  const assignments = await context.request.get('/api/v1/me/assignments', {
    headers: { 'X-Requested-With': 'asafa-web' },
  });
  const body = (await assignments.json()) as {
    items: { classId: string; className: string; subjectId: string; subjectName: string }[];
  };
  const sheet = body.items.find(
    (s) => s.className === 'Primary 4' && s.subjectName === 'Mathematics',
  );
  expect(sheet).toBeDefined();
  await throttle(context, page);
  await page.goto(`/teacher/scores/${sheet?.classId}/${sheet?.subjectId}`, { waitUntil: 'load' });
  await expect(page.getByLabel(/Test 1/).first()).toBeVisible();
  report('Score entry (cold)', await timings(page));
});

test('Parent results page, cold cache', async ({ browser, request }, testInfo) => {
  await publishJss2(request, 0);
  // The generic page for an unknown link is the same page and JavaScript as a real one.
  const context = await browser.newContext(testInfo.project.use);
  const page = await context.newPage();
  await throttle(context, page);
  await page.goto('/r/aaaaaaaaaaaaaaaaaaaaaa', { waitUntil: 'load' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  report('Parent page (cold)', await timings(page));
  await context.close();
});
