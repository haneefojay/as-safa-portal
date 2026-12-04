import { type AcademicSession, MAX_PAGE_SIZE, type Paginated } from '@asafa/shared';
import type { Metadata } from 'next';
import { apiServer } from '@/lib/api-server';
import { SessionsManager } from './sessions-manager';

export const metadata: Metadata = { title: 'Sessions and terms' };

export default async function SessionsPage() {
  // A school adds one session a year; one page holds them all.
  const initial = await apiServer<Paginated<AcademicSession>>(
    `/sessions?pageSize=${MAX_PAGE_SIZE}`,
  );
  return <SessionsManager initial={initial} />;
}
