import type { Settings } from '@asafa/shared';
import { ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { apiServer, requireRole } from '@/lib/api-server';
import { AdminsManager } from './admins-manager';

export const metadata: Metadata = { title: 'Admins' };

export default async function AdminsPage() {
  // Admins see the rest of /admin, but this page is the Super Admin's alone (brief §5.1).
  await requireRole('SUPER_ADMIN');
  // The API enforces the limit too; this is for the count and the notice.
  const settings = await apiServer<Settings>('/settings');
  const maxAdmins = settings['limits.maxAdmins'];
  return (
    <>
      <PageHeader
        title="Admins"
        icon={<ShieldCheck />}
        description={`Admins run the portal day to day. Up to ${maxAdmins} can be active at once.`}
      />
      <AdminsManager maxAdmins={maxAdmins} />
    </>
  );
}
