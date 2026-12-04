'use client';

import { type MeResponse, Role, isRole } from '@asafa/shared';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  House,
  PencilLine,
  Upload,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { Notice } from '@/components/notice';
import { PasswordInput } from '@/components/password-input';
import { StatTile } from '@/components/stat-tile';
import { PageHeader } from '@/components/page-header';
import { AuthProvider } from '@/components/providers/auth-provider';
import { AuthShell } from '@/components/shells/auth-shell';
import { PortalShell } from '@/components/shells/portal-shell';
import { SiteShell } from '@/components/shells/site-shell';
import { WebsitePlaceholder } from '@/components/shells/website-placeholder';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardLabel,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
      data-dev-chrome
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
              selected ? 'bg-paper text-brand-600 ring-1 ring-line' : 'font-normal text-ink-600',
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
          icon={<BookOpen />}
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
  if (role === Role.SUPER_ADMIN) return <SuperAdminHome />;
  return <AdminStudents />;
}

type StudentRow = {
  id: string;
  name: string;
  admissionNumber: string;
  className: string;
  parentPhone: string;
};

const STUDENTS: StudentRow[] = [
  ['Abdullahi, Hadiza', 'ASA/2026/0029', 'JSS1 C', '0803 412 7781'],
  ['Achebe, Chisom', 'ASA/2023/0011', 'SS1 B', '0816 220 9043'],
  ['Adebayo, Bisola', 'ASA/2026/0043', 'JSS1 A', '0705 118 3320'],
  ['Adeleke, Adeola', 'ASA/2021/0033', 'SS3 C', '0812 004 5567'],
  ['Bello, Aisha', 'ASA/2026/0142', 'JSS2 A', '0803 123 4567'],
  ['Okafor, Chinedu', 'ASA/2026/0151', 'JSS2 A', '0909 771 2034'],
].map(([name, admissionNumber, className, parentPhone], index) => ({
  id: String(index + 1),
  name: name ?? '',
  admissionNumber: admissionNumber ?? '',
  className: className ?? '',
  parentPhone: parentPhone ?? '',
}));

const studentColumns: ColumnDef<StudentRow, unknown>[] = [
  { accessorKey: 'name', header: 'Student', meta: { primary: true } },
  { accessorKey: 'admissionNumber', header: 'Admission number' },
  { accessorKey: 'className', header: 'Class' },
  { accessorKey: 'parentPhone', header: "Parent's phone", meta: { align: 'right' } },
];

function AdminStudents() {
  return (
    <div className="grid gap-5">
      <PageHeader
        title="Students"
        icon={<GraduationCap />}
        description="312 students in 2026/2027, First Term."
        actions={
          <>
            <Button variant="secondary">
              <Upload aria-hidden="true" />
              Import spreadsheet
            </Button>
            <Button>
              <UserPlus aria-hidden="true" />
              Add student
            </Button>
          </>
        }
        className="pb-1"
      />
      <Notice
        tone="warning"
        title="3 students have no class for 2026/2027"
        action={
          <Link href="#" className="text-small font-semibold text-brand-600 hover:underline">
            Place them in classes
          </Link>
        }
      >
        They will not appear on any score sheet until they are in a class.
      </Notice>
      <Tabs defaultValue="all">
        <TabsList aria-label="Filter by section">
          <TabsTrigger value="all">All 312</TabsTrigger>
          <TabsTrigger value="jss">JSS 168</TabsTrigger>
          <TabsTrigger value="ss">SS 144</TabsTrigger>
        </TabsList>
      </Tabs>
      <DataTable
        label="Students in 2026/2027"
        columns={studentColumns}
        data={STUDENTS}
        getRowId={(row) => row.id}
        getRowHref={(row) => `/admin/students/${row.id}`}
        pagination={{ page: 1, pageSize: 6, total: 312, noun: 'students' }}
        onPageChange={() => undefined}
      />
    </div>
  );
}

function SuperAdminHome() {
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Good morning, Mr Bakare"
        icon={<House />}
        description="First Term, 2026/2027. Scores close on 11 Dec 2026."
        className="pb-0"
      />
      <section aria-label="This term" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Score sheets complete" value="41 of 56" hint="15 still open" href="#" />
        <StatTile label="Classes ready to publish" value="4" hint="JSS1 A to JSS2 B" href="#" />
        <StatTile
          label="Students without a class"
          value="3"
          hint="Not on any score sheet"
          href="#"
        />
        <StatTile label="SMS sent this term" value="280" hint="274 delivered" href="#" />
      </section>
      <Card>
        <CardHeader>
          <div className="grid gap-1">
            <CardLabel>Current term</CardLabel>
            <CardDescription>Shown on report cards and in every SMS to parents.</CardDescription>
          </div>
          <Button variant="secondary" size="sm" className="rounded-full">
            <PencilLine aria-hidden="true" />
            Edit
          </Button>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 gap-y-3 text-body sm:grid-cols-[10rem_1fr]">
            <dt className="text-ink-600">Session</dt>
            <dd>2026/2027</dd>
            <dt className="text-ink-600">Term</dt>
            <dd>First Term</dd>
            <dt className="text-ink-600">Scores close</dt>
            <dd>11 Dec 2026</dd>
            <dt className="text-ink-600">Resumption date</dt>
            <dd>12 Jan 2027</dd>
          </dl>
        </CardContent>
      </Card>
    </div>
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
            <WebsitePlaceholder />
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
          <div className="text-center">
            <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.02em]">Welcome back</h1>
            <p className="mt-2 text-body text-ink-600">Log in to the As-Safa Academy portal.</p>
          </div>
          <form className="mt-8 grid gap-5" onSubmit={(event) => event.preventDefault()}>
            <FormField
              label="Login ID"
              helper="Students: Admission Number. Teachers: Teacher ID. Admins: username."
            >
              <FormControl>
                <Input
                  autoComplete="username"
                  autoCapitalize="none"
                  placeholder="e.g. ASA/2026/0142"
                />
              </FormControl>
            </FormField>
            <FormField label="Password">
              <FormControl>
                <PasswordInput autoComplete="current-password" />
              </FormControl>
            </FormField>
            <Button type="submit" size="lg" block className="mt-1">
              Log in
              <ArrowRight aria-hidden="true" />
            </Button>
          </form>
          <p className="mt-6 text-center text-small text-ink-600">
            Forgotten your password? Ask the school office to reset it.
          </p>
        </AuthShell>
      </>
    );
  }

  return (
    <AuthProvider me={SAMPLE_USERS[safeRole]}>
      <Switcher shell="portal" role={safeRole} />
      <PortalShell term="First Term, 2026/2027">
        <PortalSample role={safeRole} />
      </PortalShell>
      <Toaster />
    </AuthProvider>
  );
}
