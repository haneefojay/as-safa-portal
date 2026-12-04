import { requireRole } from '@/lib/api-server';

/** Only the admin area's role(s) may open these pages; anyone else gets a 404. */
export default async function AdminAreaLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireRole('ADMIN', 'SUPER_ADMIN');
  return children;
}
