import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthProvider } from '@/components/providers/auth-provider';
import { QueryProvider } from '@/components/providers/query-provider';
import { PortalShell } from '@/components/shells/portal-shell';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { getCurrentUser } from '@/lib/api-server';
import { CHANGE_PASSWORD_PATH, PATH_HEADER, loginUrl } from '@/lib/auth-redirect';

/**
 * Every portal page: the API decides who is logged in (`GET /auth/me`, ADR-0016). No session →
 * login, returning here afterwards; a password change pending → the change-password form.
 */
export default async function PortalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const me = await getCurrentUser();
  if (!me) {
    const path = (await headers()).get(PATH_HEADER);
    redirect(loginUrl(path));
  }
  if (me.user.mustChangePassword) redirect(CHANGE_PASSWORD_PATH);

  return (
    <AuthProvider me={me}>
      <QueryProvider>
        <TooltipProvider delayDuration={300}>
          <PortalShell>{children}</PortalShell>
          <Toaster />
        </TooltipProvider>
      </QueryProvider>
    </AuthProvider>
  );
}
