import 'server-only';
import { type Department, MAX_PAGE_SIZE, type Paginated, type SchoolClass } from '@asafa/shared';
import { apiServer } from './api-server';

export type ClassOptions = { classes: SchoolClass[]; departments: Department[] };

/**
 * Active classes (in the school's order) and departments, for class pickers and list filters.
 * One page is enough: a school has a few dozen classes at most (Q2, Q6).
 */
export async function getClassOptions(): Promise<ClassOptions> {
  const [classes, departments] = await Promise.all([
    apiServer<Paginated<SchoolClass>>(`/classes?active=true&pageSize=${MAX_PAGE_SIZE}`),
    apiServer<Paginated<Department>>(`/departments?pageSize=${MAX_PAGE_SIZE}`),
  ]);
  return { classes: classes.items, departments: departments.items };
}
