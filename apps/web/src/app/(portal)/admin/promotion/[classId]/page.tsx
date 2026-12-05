import {
  MAX_PAGE_SIZE,
  type Paginated,
  type PromotionClass as ClassData,
  type SchoolClass,
} from '@asafa/shared';
import { CalendarX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { isApiError } from '@/lib/api-client';
import { apiServer } from '@/lib/api-server';
import { resolvePromotionSession, sessionQuery } from '../sessions';
import { PromotionClassScreen } from './promotion-class-screen';

type Props = {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ sessionId?: string | string[] }>;
};

const load = cache(async (sessionId: string, classId: string): Promise<ClassData> => {
  try {
    return await apiServer<ClassData>(
      `/sessions/${encodeURIComponent(sessionId)}/promotion?classId=${encodeURIComponent(classId)}`,
    );
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { session } = await resolvePromotionSession(searchParams);
  if (!session) return { title: 'Promotion' };
  const data = await load(session.id, (await params).classId);
  return { title: `Promotion, ${data.className}` };
}

/** FE-7.1: record each student's end-of-session outcome for one class. */
export default async function PromotionClassPage({ params, searchParams }: Props) {
  const [{ classId }, { session }] = await Promise.all([
    params,
    resolvePromotionSession(searchParams),
  ]);
  if (!session) {
    return (
      <>
        <PageHeader title="Promotion" />
        <EmptyState
          icon={<CalendarX />}
          title="There is no session yet."
          action={
            <Button asChild variant="secondary">
              <Link href="/admin/academics/sessions">Go to sessions and terms</Link>
            </Button>
          }
        />
      </>
    );
  }
  const [data, classes] = await Promise.all([
    load(session.id, classId),
    apiServer<Paginated<SchoolClass>>(`/classes?pageSize=${MAX_PAGE_SIZE}`),
  ]);
  const options = classes.items
    .filter((c) => c.isActive)
    .sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'en', { numeric: true }),
    )
    .map(({ id, name }) => ({ id, name }));
  return (
    <PromotionClassScreen
      data={data}
      classes={options}
      backHref={`/admin/promotion${sessionQuery(session.id)}`}
    />
  );
}
