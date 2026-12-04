import {
  type AcademicSession,
  MAX_PAGE_SIZE,
  type Paginated,
  type SchoolClass,
} from '@asafa/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { ClassDetail } from './class-detail';

type Props = { params: Promise<{ id: string }> };

// There is no GET /classes/:id: the list is small (Q6), so the page finds the class in it.
// Cached per request: the title and the page share one call.
const loadClass = cache(async (id: string): Promise<SchoolClass | undefined> => {
  const classes = await apiServer<Paginated<SchoolClass>>(`/classes?pageSize=${MAX_PAGE_SIZE}`);
  return classes.items.find((item) => item.id === id);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const schoolClass = await loadClass((await params).id);
  return { title: schoolClass?.name ?? 'Class' };
}

export default async function ClassPage({ params }: Props) {
  const { id } = await params;
  const [schoolClass, sessions, context] = await Promise.all([
    loadClass(id),
    apiServer<Paginated<AcademicSession>>(`/sessions?pageSize=${MAX_PAGE_SIZE}`),
    getAcademicContext(),
  ]);
  if (!schoolClass) notFound();
  return (
    <ClassDetail
      schoolClass={schoolClass}
      sessions={sessions.items.map(({ terms: _terms, ...session }) => session)}
      currentSessionId={context.activeSession?.id ?? sessions.items[0]?.id ?? null}
    />
  );
}
