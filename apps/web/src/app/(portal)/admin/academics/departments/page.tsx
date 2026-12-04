import { type Department, MAX_PAGE_SIZE, type Paginated } from '@asafa/shared';
import type { Metadata } from 'next';
import { apiServer } from '@/lib/api-server';
import { DepartmentsManager } from './departments-manager';

export const metadata: Metadata = { title: 'Departments' };

export default async function DepartmentsPage() {
  const initial = await apiServer<Paginated<Department>>(`/departments?pageSize=${MAX_PAGE_SIZE}`);
  return <DepartmentsManager initial={initial} />;
}
