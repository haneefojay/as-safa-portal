'use client';

import { type MeResponse, Role, isRole } from '@asafa/shared';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { AuthProvider } from '@/components/providers/auth-provider';
import { AuthShell } from '@/components/shells/auth-shell';
import { PortalShell } from '@/components/shells/portal-shell';
import { SiteShell } from '@/components/shells/site-shell';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormControl, FormField } from '@/components/form-field';
import { Input } from '@/components/ui/input';
import { Toaster } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';

const SAMPLE_USERS: Record<Role, MeResponse> = {
  SUPER_ADMIN: {
    user: {
      id: '00000000-0000-4000-8000-000000000001',
      role: 'SUPER_ADMIN',
      displayName: 'Mr Tunde Bakare',
      mustChangePassword: false,
      loginId: 'superadmin',
    },
    profile: { kind: 'ADMIN' },
  },
  ADMIN: {
    user: {
      id: '00000000-0000-4000-8000-000000000002',
      role: 'ADMIN',
      displayName: 'Mrs Bisola Adewale',
      mustChangePassword: false,
      loginId: 'badewale',
    },
    profile: { kind: 'ADMIN' },
  },
  TEACHER: {
    user: {
      id: '00000000-0000-4000-8000-000000000003',
      role: 'TEACHER',
      displayName: 'Funmilayo Ogunleye',
      mustChangePassword: false,
      loginId: 'TCH-014',
    },
    profile: {
      kind: 'TEACHER',
      firstName: 'Funmilayo',
      lastName: 'Ogunleye',
      teacherNumber: 'TCH-014',
    },
  },
  STUDENT: {
    user: {
      id: '00000000-0000-4000-8000-000000000004',
      role: 'STUDENT',
      displayName: 'Aisha Bello',
      mustChangePassword: false,
      loginId: 'ASA/2026/0142',
    },
    profile: {
      kind: 'STUDENT',
      firstName: 'Aisha',
      middleName: null,
      lastName: 'Bello',
      admissionNumber: 'ASA/2026/0142',
      className: 'JSS2 A',
    },
  },
};

const OPTIONS: Array<{ shell: string; role?: Role; label: string }> = [
  { shell: 'portal', role: Role.SUPER_ADMIN, label: 'Portal: Super Admin' },
  { shell: 'portal', role: Role.ADMIN, label: 'Portal: Admin' },
  { shell: 'portal', role: Role.TEACHER, label: 'Portal: Teacher' },
  { shell: 'portal', role: Role.STUDENT, label: 'Portal: Student' },
  { shell: 'site', label: 'Website' },
  { shell: 'auth', label: 'Login' },
];

function Switcher({ shell, role }: { shell: string; role: string }) {
  return (
    <div
      data-print-hide
      className={cn(
        'flex flex-wrap gap-1 border-b border-line bg-subtle px-2 py-1',
        // The portal sidebar is fixed on desktop; keep the switcher beside it, not under it.
        shell === 'portal' && 'lg:ml-[var(--sidebar-width)]',
      )}
    >
      {OPTIONS.map((option) => {
        const selected = option.shell === shell && (!option.role || option.role === role);
        const href = `/dev/shells?shell=${option.shell}${option.role ? `&role=${option.role}` : ''}`;
        return (
          <Link
            key={href}
            href={href}
            aria-current={selected ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-9 items-center rounded-sm px-2 text-micro',
              selected ? 'bg-paper text-brand-700 ring-1 ring-line' : 'font-normal text-ink-600',
            )}
          >
            {option.label}
          </Link>
        );
      })}
    </div>
  );
}

function PortalSample({ role }: { role: Role }) {
  if (role === Role.TEACHER) {
    return (
      <>
        <PageHeader
          title="Good morning, Mrs Ogunleye"
          description="First Term, 2026/2027. Scores close on 11 Dec 2026."
        />
        <section aria-labelledby="mine" className="grid gap-3">
          <h2 id="mine" className="text-h2">
            My classes and subjects
          </h2>
          {[
            ['JSS2 A', 'Basic Science', 'INCOMPLETE', '31 of 38 entered'],
            ['JSS2 B', 'Basic Science', 'READY', '36 of 36 entered'],
            ['JSS3 A', 'Basic Technology', 'DRAFT', 'Not started'],
          ].map(([cls, subject, status, note]) => (
            <Card key={`${cls}-${subject}`}>
              <CardHeader>
                <div>
                  <CardTitle>
                    {cls}, {subject}
                  </CardTitle>
                  <p className="text-small text-ink-600 tabular-nums">{note}</p>
                </div>
                <StatusBadge status={status as 'READY'} />
              </CardHeader>
              <CardContent>
                <Button size="sm" variant={status === 'READY' ? 'secondary' : 'primary'}>
                  {status === 'READY' ? 'Review scores' : 'Enter scores'}
                </Button>
              </CardContent>
            </Card>
          ))}
        </section>
      </>
    );
  }
  if (role === Role.STUDENT) {
    return (
      <>
        <PageHeader title="Aisha Bello" description="JSS2 A, Admission Number ASA/2026/0142" />
        <EmptyState
          title="No published results yet."
          description="Your First Term results appear here once the school publishes them."
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title="Students"
        description="312 students in 2026/2027."
        actions={
          <>
            <Button variant="secondary">Import spreadsheet</Button>
            <Button>Add student</Button>
          </>
        }
      />
      <EmptyState
        title="The student list is built in FE-1.3."
        description="This page shows the shell with placeholder content."
      />
    </>
  );
}

export function ShellsPreview({ shell, role }: { shell: string; role: string }) {
  const safeRole: Role = isRole(role) ? role : Role.ADMIN;

  if (shell === 'site') {
    return (
      <>
        <Switcher shell={shell} role={safeRole} />
        <SiteShell>
          <div className="mx-auto max-w-[var(--content-max)] px-4 py-12 lg:px-8 lg:py-16">
            <h1 className="max-w-2xl font-display text-display text-brand-900">
              A calm, disciplined place to learn, from Nursery to SS3.
            </h1>
            <p className="mt-4 max-w-xl text-body text-ink-600">
              TODO(content): the school&apos;s own words go here (FE-8).
            </p>
          </div>
        </SiteShell>
      </>
    );
  }

  if (shell === 'auth') {
    return (
      <>
        <Switcher shell={shell} role={safeRole} />
        <AuthShell>
          <h1 className="text-h2">Log in</h1>
          <p className="mt-1 text-small text-ink-600">
            Use the Login ID and password the school gave you.
          </p>
          <form className="mt-6 grid gap-4" onSubmit={(event) => event.preventDefault()}>
            <FormField
              label="Login ID"
              helper="Students: Admission Number. Teachers: Teacher ID. Admins: username."
            >
              <FormControl>
                <Input autoComplete="username" />
              </FormControl>
            </FormField>
            <FormField label="Password">
              <FormControl>
                <Input type="password" autoComplete="current-password" />
              </FormControl>
            </FormField>
            <Button type="submit" block>
              Log in
            </Button>
            <p className="text-small text-ink-600">
              Forgotten your password? Ask the school office to reset it.
            </p>
          </form>
        </AuthShell>
      </>
    );
  }

  return (
    <AuthProvider me={SAMPLE_USERS[safeRole]}>
      <Switcher shell="portal" role={safeRole} />
      <PortalShell>
        <PortalSample role={safeRole} />
      </PortalShell>
      <Toaster />
    </AuthProvider>
  );
}
