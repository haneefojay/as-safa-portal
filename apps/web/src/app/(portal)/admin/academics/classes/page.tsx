import { MAX_PAGE_SIZE, type Paginated, type SchoolClass } from '@asafa/shared';
import type { Metadata } from 'next';
import { apiServer } from '@/lib/api-server';
import { ClassesManager } from './classes-manager';

export const metadata: Metadata = { title: 'Classes' };

export default async function ClassesPage() {
  // A school has a few dozen classes at most (Q6); one page holds them all, active or not.
  const initial = await apiServer<Paginated<SchoolClass>>(`/classes?pageSize=${MAX_PAGE_SIZE}`);
  return <ClassesManager initial={initial} />;
}
