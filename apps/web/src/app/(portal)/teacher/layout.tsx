import { requireRole } from '@/lib/api-server';

/** Only the teacher area's role(s) may open these pages; anyone else gets a 404. */
export default async function TeacherAreaLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireRole('TEACHER');
  return children;
}
