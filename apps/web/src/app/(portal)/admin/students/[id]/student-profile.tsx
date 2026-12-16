'use client';

import type { Student, StudentWithPassword, TemporaryPassword } from '@asafa/shared';
import { formatPhoneForDisplay } from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EllipsisVertical,
  KeyRound,
  LockOpen,
  Pencil,
  Trash2,
  UserRoundCheck,
  UserRoundX,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type Credential, CredentialDialog } from '@/components/credential-dialog';
import { Facts } from '@/components/facts';
import { PageHeader } from '@/components/page-header';
import { PersonStatusBadge } from '@/components/person-status-badge';
import { StudentPhoto } from '@/components/student-photo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import type { ClassOptions } from '@/lib/class-options';
import { formatDate, formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { fullName } from '@/lib/names';
import { StudentForm, changedProfileFields, studentToFormValues } from '../student-form';

type Dialog = 'reset' | 'deactivate' | 'reactivate' | 'delete' | null;

/** FE-1.3 profile: details with Edit, photo, account and the actions menu. */
export function StudentProfile({
  initialStudent,
  options,
  canDelete = false,
}: {
  initialStudent: Student;
  options: ClassOptions;
  /** Super Admin only (ADR-0024): permanently delete a record added by mistake. */
  canDelete?: boolean;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const queryKey = ['student', initialStudent.id];
  const { data: student } = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiClient.get<Student>(`/students/${initialStudent.id}`, { signal }),
    initialData: initialStudent,
  });
  const [editing, setEditing] = React.useState(false);
  const [dialog, setDialog] = React.useState<Dialog>(null);
  const [credential, setCredential] = React.useState<Credential | null>(null);
  const name = fullName(student);
  const withdrawn = student.status === 'WITHDRAWN';

  function saved(next: Student) {
    queryClient.setQueryData(queryKey, next);
    void queryClient.invalidateQueries({ queryKey: ['students'] });
  }

  function showPassword(password: string, current: Student) {
    setCredential({
      name: fullName(current),
      loginIdLabel: 'Admission Number',
      loginId: current.admissionNumber,
      password,
      ...(current.currentEnrollment ? { detail: current.currentEnrollment.className } : {}),
    });
  }

  async function clearLockout() {
    try {
      await apiClient.post(`/students/${student.id}/clear-lockout`);
      toast.success(`${name} can try logging in again now.`);
    } catch (error) {
      toast.error(friendlyMessage(error));
    }
  }

  const enrollment = student.currentEnrollment;

  return (
    <>
      <PageHeader
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{enrollment ? enrollment.className : 'No class this session'}</span>
            <PersonStatusBadge status={student.status} />
          </span>
        }
        context={
          <Link href="/admin/students" className="font-semibold text-brand-600 hover:underline">
            Students
          </Link>
        }
        actions={
          editing ? null : (
            <>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" />
                Edit details
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary">
                    <EllipsisVertical aria-hidden="true" />
                    More actions
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {withdrawn ? (
                    <DropdownMenuItem onSelect={() => setDialog('reactivate')}>
                      <UserRoundCheck aria-hidden="true" />
                      Reactivate
                    </DropdownMenuItem>
                  ) : (
                    <>
                      <DropdownMenuItem onSelect={() => setDialog('reset')}>
                        <KeyRound aria-hidden="true" />
                        Reset password
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void clearLockout()}>
                        <LockOpen aria-hidden="true" />
                        Clear login lockout
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem destructive onSelect={() => setDialog('deactivate')}>
                        <UserRoundX aria-hidden="true" />
                        Deactivate
                      </DropdownMenuItem>
                    </>
                  )}
                  {canDelete ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem destructive onSelect={() => setDialog('delete')}>
                        <Trash2 aria-hidden="true" />
                        Delete permanently
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )
        }
      />

      {editing ? (
        <div className="mx-auto w-full max-w-3xl">
          <StudentForm
            mode="edit"
            options={options}
            defaultValues={studentToFormValues(student)}
            submitLabel="Save changes"
            onCancel={() => setEditing(false)}
            onSubmit={async (values) => {
              const changes = changedProfileFields(student, values);
              if (Object.keys(changes).length > 0) {
                saved(await apiClient.patch<Student>(`/students/${student.id}`, changes));
                toast.success('Details saved.');
              }
              setEditing(false);
            }}
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <Facts
                items={[
                  ['Admission Number', student.admissionNumber],
                  ['Student ID', student.studentNumber],
                  ['Date of birth', `${formatDate(student.dateOfBirth)} (age ${student.age})`],
                  [
                    'Class',
                    enrollment
                      ? [enrollment.className, enrollment.departmentName].filter(Boolean).join(', ')
                      : 'No class this session',
                  ],
                  ["Parent's phone", formatPhoneForDisplay(student.parentPhone)],
                  ['State of origin', student.stateOfOrigin],
                  ['Residency', student.residency === 'DAY' ? 'Day student' : 'Boarding'],
                  ['Home address', student.homeAddress],
                ]}
              />
            </CardContent>
          </Card>

          <div className="grid gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Photo</CardTitle>
              </CardHeader>
              <CardContent>
                <StudentPhoto
                  studentId={student.id}
                  name={name}
                  hasPhoto={student.hasPhoto}
                  version={student.updatedAt}
                  onChanged={() => void queryClient.invalidateQueries({ queryKey })}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Login</CardTitle>
              </CardHeader>
              <CardContent>
                <Facts
                  items={[
                    ['Login ID', student.admissionNumber],
                    [
                      'Access',
                      student.account.status === 'ACTIVE' ? 'Can log in' : 'Cannot log in',
                    ],
                    [
                      'Password',
                      student.account.mustChangePassword
                        ? 'Must be changed at next login'
                        : 'Chosen by the student',
                    ],
                    [
                      'Last login',
                      student.account.lastLoginAt
                        ? formatDateTime(student.account.lastLoginAt)
                        : 'Never',
                    ],
                  ]}
                />
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={dialog === 'reset'}
        onOpenChange={(open) => setDialog(open ? 'reset' : null)}
        title={`Reset ${name}’s password?`}
        description="They are logged out on every phone and must choose a new password when they next log in. You will see the new password once."
        confirmLabel="Reset password"
        onConfirm={async () => {
          const { temporaryPassword } = await apiClient.post<TemporaryPassword>(
            `/students/${student.id}/reset-password`,
          );
          setDialog(null);
          showPassword(temporaryPassword, student);
          void queryClient.invalidateQueries({ queryKey });
        }}
      />

      <ConfirmDialog
        open={dialog === 'deactivate'}
        onOpenChange={(open) => setDialog(open ? 'deactivate' : null)}
        title={`Deactivate ${name}?`}
        description="They are marked as withdrawn and can no longer log in. Their records and results are kept, and you can reactivate them later."
        confirmLabel="Deactivate"
        destructive
        onConfirm={async () => {
          saved(await apiClient.post<Student>(`/students/${student.id}/deactivate`));
          setDialog(null);
          toast.success(`${name} has been deactivated.`);
        }}
      />

      <ConfirmDialog
        open={dialog === 'reactivate'}
        onOpenChange={(open) => setDialog(open ? 'reactivate' : null)}
        title={`Reactivate ${name}?`}
        description="They become an active student again and get a new password, which you will see once."
        confirmLabel="Reactivate"
        onConfirm={async () => {
          const result = await apiClient.post<StudentWithPassword>(
            `/students/${student.id}/reactivate`,
          );
          saved(result.student);
          setDialog(null);
          showPassword(result.temporaryPassword, result.student);
        }}
      />

      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(open) => setDialog(open ? 'delete' : null)}
        title={`Delete ${name} permanently?`}
        description="Only for a record added by mistake, such as a duplicate. The student, their login and their class place are removed for good. A student who has scores, report cards or has signed in cannot be deleted: deactivate them instead."
        acknowledgement="I understand this cannot be undone."
        confirmLabel="Delete permanently"
        destructive
        onConfirm={async () => {
          await apiClient.delete(`/students/${student.id}`);
          setDialog(null);
          toast.success(`${name} has been deleted.`);
          await queryClient.invalidateQueries({ queryKey: ['students'] });
          queryClient.removeQueries({ queryKey });
          router.replace('/admin/students');
        }}
      />

      <CredentialDialog credential={credential} onAcknowledge={() => setCredential(null)} />
    </>
  );
}
