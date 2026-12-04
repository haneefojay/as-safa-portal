import { requireRole } from '@/lib/api-server';

/** Only the student area's role(s) may open these pages; anyone else gets a 404. */
export default async function StudentAreaLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireRole('STUDENT');
  return children;
}
