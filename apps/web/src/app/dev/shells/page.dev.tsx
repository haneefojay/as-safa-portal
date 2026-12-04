import type { Metadata } from 'next';
import { ShellsPreview } from './preview';

export const metadata: Metadata = { title: 'Shells' };

export default async function ShellsPage({
  searchParams,
}: {
  searchParams: Promise<{ shell?: string; role?: string }>;
}) {
  const { shell, role } = await searchParams;
  return <ShellsPreview shell={shell ?? 'portal'} role={role ?? 'ADMIN'} />;
}
