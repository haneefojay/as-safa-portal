import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect } from '@playwright/test';
import { E2E_SUPERADMIN_PASSWORD, SUPERADMIN_LOGIN_ID } from './credentials';

export const HEADERS = { 'X-Requested-With': 'asafa-web' };

export type Jss2Student = {
  enrollmentId: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
};

export type Jss2 = {
  classId: string;
  firstTermId: string;
  secondTermId: string;
  student: Jss2Student;
};

/** Log the request context in as the Super Admin and return a JSON getter. */
export async function apiAsSuperAdmin(request: APIRequestContext) {
  const login = await request.post('/api/v1/auth/login', {
    headers: HEADERS,
    data: { loginId: SUPERADMIN_LOGIN_ID, password: E2E_SUPERADMIN_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  return async <T>(path: string): Promise<T> => {
    const response = await request.get(`/api/v1${path}`, { headers: HEADERS });
    expect(response.ok(), path).toBe(true);
    return (await response.json()) as T;
  };
}

/**
 * As the Super Admin, through the API: make sure the seeded JSS2 (complete, ready to publish) is
 * published for the active term, with parents texted (the Fake provider in tests), and pick one
 * of its students by index (each Playwright project uses its own). Also finds the unpublished
 * Second Term. Shared by flows 3 and 4; leaves JSS2 published and the context logged out.
 */
export async function publishJss2(request: APIRequestContext, studentIndex: number): Promise<Jss2> {
  const get = await apiAsSuperAdmin(request);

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
    const published = await request.post(`/api/v1${base}/publish`, {
      headers: { ...HEADERS, 'Idempotency-Key': randomUUID() },
      data: { notifyParents: true },
    });
    expect([200, 409], await published.text()).toContain(published.status());
  }
  expect((await get<{ status: string }>(`${base}/publication`)).status).toBe('PUBLISHED');

  const review = await get<{ students: Jss2Student[] }>(`${base}/review`);
  const student = review.students[studentIndex];
  expect(student).toBeDefined();
  await request.post('/api/v1/auth/logout', { headers: HEADERS });
  return {
    classId: jss2?.id ?? '',
    firstTermId: firstTermId ?? '',
    secondTermId: secondTermId ?? '',
    student: student!,
  };
}
