'use client';

import type { TeacherWithPassword } from '@asafa/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, UserPlus } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { type Credential, CredentialDialog } from '@/components/credential-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { fullName } from '@/lib/names';
import { EMPTY_TEACHER, TeacherForm } from '../teacher-form';

type Created = { id: string; name: string; credential: Credential | null };

/** FE-1.4 create: form → Teacher ID and one-time password → "Add another" or "View profile". */
export function NewTeacher() {
  const queryClient = useQueryClient();
  const [created, setCreated] = React.useState<Created | null>(null);
  const [formKey, setFormKey] = React.useState(0);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  if (created && !created.credential) {
    return (
      <Card>
        <CardContent className="grid justify-items-start gap-4 py-6">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="flex items-center gap-2 text-h2 outline-none"
          >
            <CircleCheck className="size-6 text-success-600" aria-hidden="true" />
            {created.name} has been added
          </h2>
          <p className="text-body text-ink-600">
            They can log in now with their Teacher ID and the password you noted. Assign their
            classes and subjects next.
          </p>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button
              onClick={() => {
                setCreated(null);
                setFormKey((key) => key + 1);
              }}
            >
              <UserPlus aria-hidden="true" />
              Add another
            </Button>
            <Button asChild variant="secondary">
              <Link href={`/admin/teachers/${created.id}`}>View profile</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <TeacherForm
        key={formKey}
        defaultValues={EMPTY_TEACHER}
        submitLabel="Add teacher"
        onSubmit={async (values) => {
          const { teacher, temporaryPassword } = await apiClient.post<TeacherWithPassword>(
            '/teachers',
            values,
          );
          void queryClient.invalidateQueries({ queryKey: ['teachers'] });
          const name = fullName(teacher);
          setCreated({
            id: teacher.id,
            name,
            credential: {
              name,
              loginIdLabel: 'Teacher ID',
              loginId: teacher.teacherNumber,
              password: temporaryPassword,
            },
          });
        }}
      />
      <CredentialDialog
        credential={created?.credential ?? null}
        onAcknowledge={() => {
          setCreated((current) => (current ? { ...current, credential: null } : null));
          requestAnimationFrame(() => headingRef.current?.focus());
        }}
      />
    </>
  );
}
