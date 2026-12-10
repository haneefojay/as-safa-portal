import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthProvider } from '@/components/providers/auth-provider';
import { QueryProvider } from '@/components/providers/query-provider';
import { SchoolProvider } from '@/components/providers/school-provider';
import { PortalShell } from '@/components/shells/portal-shell';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { termLabel } from '@/lib/academic';
import { getAcademicContext, getCurrentUser, getPublicSchool } from '@/lib/api-server';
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
  // The header shows the active term on every screen (FE-2.1). A failed call must not take the
  // whole portal down: the shell then shows nothing there and the page reports its own error.
  // The school's name and uploaded logo (Settings) brand the shell; null falls back to the crest.
  const [term, school] = await Promise.all([
    getAcademicContext().then(
      (context) => termLabel(context) ?? 'No active term',
      () => null,
    ),
    getPublicSchool(),
  ]);

  return (
    <AuthProvider me={me}>
      <SchoolProvider school={school}>
        <QueryProvider>
          <TooltipProvider delayDuration={300}>
            <PortalShell term={term}>{children}</PortalShell>
            <Toaster />
          </TooltipProvider>
        </QueryProvider>
      </SchoolProvider>
    </AuthProvider>
  );
}
