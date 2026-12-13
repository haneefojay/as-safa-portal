'use client';

import {
  type Teacher,
  type TeacherWithPassword,
  type TemporaryPassword,
  formatPhoneForDisplay,
} from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EllipsisVertical,
  KeyRound,
  LockOpen,
  Pencil,
  UserRoundCheck,
  UserRoundX,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type Credential, CredentialDialog } from '@/components/credential-dialog';
import { Facts } from '@/components/facts';
import { SignaturePad } from '@/components/signature/signature-pad';
import { PageHeader } from '@/components/page-header';
import { PersonStatusBadge } from '@/components/person-status-badge';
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
import { formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { fullName } from '@/lib/names';
import { TeacherForm, changedTeacherFields, teacherToFormValues } from '../teacher-form';
import { AssignmentsEditor } from './assignments-editor';
import { RevokeTeacherDialog } from './revoke-teacher-dialog';

type Dialog = 'reset' | 'revoke' | 'restore' | null;

/** FE-1.4 profile: details with Edit, classes this session (FE-2.4), account actions. */
export function TeacherProfile({
  initialTeacher,
  sessionId,
}: {
  initialTeacher: Teacher;
  sessionId: string | null;
}) {
  const queryClient = useQueryClient();
  const queryKey = ['teacher', initialTeacher.id];
  const { data: teacher } = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiClient.get<Teacher>(`/teachers/${initialTeacher.id}`, { signal }),
    initialData: initialTeacher,
  });
  const [editing, setEditing] = React.useState(false);
  const [dialog, setDialog] = React.useState<Dialog>(null);
  const [credential, setCredential] = React.useState<Credential | null>(null);
  const name = fullName(teacher);
  const left = teacher.status === 'LEFT';

  function saved(next: Teacher) {
    queryClient.setQueryData(queryKey, next);
    void queryClient.invalidateQueries({ queryKey: ['teachers'] });
  }

  function showPassword(password: string, current: Teacher) {
    setCredential({
      name: fullName(current),
      loginIdLabel: 'Teacher ID',
      loginId: current.teacherNumber,
      password,
    });
  }

  async function clearLockout() {
    try {
      await apiClient.post(`/teachers/${teacher.id}/clear-lockout`);
      toast.success(`${name} can try logging in again now.`);
    } catch (error) {
      toast.error(friendlyMessage(error));
    }
  }

  return (
    <>
      <PageHeader
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>Teacher ID {teacher.teacherNumber}</span>
            <PersonStatusBadge status={teacher.status} />
          </span>
        }
        context={
          <Link href="/admin/teachers" className="font-semibold text-brand-600 hover:underline">
            Teachers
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
                  {left ? (
                    <DropdownMenuItem onSelect={() => setDialog('restore')}>
                      <UserRoundCheck aria-hidden="true" />
                      Restore access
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
                      <DropdownMenuItem destructive onSelect={() => setDialog('revoke')}>
                        <UserRoundX aria-hidden="true" />
                        Revoke access
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )
        }
      />

      {editing ? (
        <div className="mx-auto w-full max-w-2xl">
          <TeacherForm
            defaultValues={teacherToFormValues(teacher)}
            submitLabel="Save changes"
            onCancel={() => setEditing(false)}
            onSubmit={async (values) => {
              const changes = changedTeacherFields(teacher, values);
              if (Object.keys(changes).length > 0) {
                saved(await apiClient.patch<Teacher>(`/teachers/${teacher.id}`, changes));
                toast.success('Details saved.');
              }
              setEditing(false);
            }}
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
          <div className="grid gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent>
                <Facts
                  items={[
                    ['Teacher ID', teacher.teacherNumber],
                    ['Phone', formatPhoneForDisplay(teacher.phone)],
                    ['First name', teacher.firstName],
                    ['Surname', teacher.lastName],
                  ]}
                />
              </CardContent>
            </Card>

            <SignaturePad
              title="Teacher’s signature"
              description="Printed on report cards where this teacher is class teacher. Draw it with the teacher, or upload a photo of their signature on white paper."
              savePath={`/teachers/${teacher.id}/signature`}
              imagePath={`/teachers/${teacher.id}/signature/image`}
              updatedAt={teacher.signatureUpdatedAt}
              onSaved={() => void queryClient.invalidateQueries({ queryKey })}
            />

            <AssignmentsEditor
              teacher={teacher}
              sessionId={sessionId}
              onChanged={() => queryClient.invalidateQueries({ queryKey })}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Login</CardTitle>
            </CardHeader>
            <CardContent>
              <Facts
                items={[
                  ['Login ID', teacher.teacherNumber],
                  ['Access', teacher.account.status === 'ACTIVE' ? 'Can log in' : 'Cannot log in'],
                  [
                    'Password',
                    teacher.account.mustChangePassword
                      ? 'Must be changed at next login'
                      : 'Chosen by the teacher',
                  ],
                  [
                    'Last login',
                    teacher.account.lastLoginAt
                      ? formatDateTime(teacher.account.lastLoginAt)
                      : 'Never',
                  ],
                ]}
              />
            </CardContent>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={dialog === 'reset'}
        onOpenChange={(open) => setDialog(open ? 'reset' : null)}
        title={`Reset ${name}’s password?`}
        description="They are logged out on every device and must choose a new password when they next log in. You will see the new password once."
        confirmLabel="Reset password"
        onConfirm={async () => {
          const { temporaryPassword } = await apiClient.post<TemporaryPassword>(
            `/teachers/${teacher.id}/reset-password`,
          );
          setDialog(null);
          showPassword(temporaryPassword, teacher);
          void queryClient.invalidateQueries({ queryKey });
        }}
      />

      <RevokeTeacherDialog
        open={dialog === 'revoke'}
        onOpenChange={(open) => setDialog(open ? 'revoke' : null)}
        teacher={teacher}
        sessionId={sessionId}
        onRevoked={(next, handedOverTo) => {
          saved(next);
          setDialog(null);
          toast.success(
            handedOverTo
              ? `Classes handed over to ${handedOverTo}. ${name}’s access is revoked.`
              : `${name}’s access is revoked.`,
          );
        }}
      />

      <ConfirmDialog
        open={dialog === 'restore'}
        onOpenChange={(open) => setDialog(open ? 'restore' : null)}
        title={`Restore ${name}’s access?`}
        description="They can log in again with a new password, which you will see once. Assign their classes again on this page."
        confirmLabel="Restore access"
        onConfirm={async () => {
          const result = await apiClient.post<TeacherWithPassword>(
            `/teachers/${teacher.id}/restore`,
          );
          saved(result.teacher);
          setDialog(null);
          showPassword(result.temporaryPassword, result.teacher);
        }}
      />

      <CredentialDialog credential={credential} onAcknowledge={() => setCredential(null)} />
    </>
  );
}
