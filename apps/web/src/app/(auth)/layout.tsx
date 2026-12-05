import { AuthShell } from '@/components/shells/auth-shell';
import { getPublicSchool } from '@/lib/api-server';

export default async function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const school = await getPublicSchool();
  return <AuthShell school={school}>{children}</AuthShell>;
}
