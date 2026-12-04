'use client';

import type { StudentWithPassword } from '@asafa/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, UserPlus } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { type Credential, CredentialDialog } from '@/components/credential-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import type { ClassOptions } from '@/lib/class-options';
import { fullName } from '@/lib/names';
import { EMPTY_STUDENT, StudentForm } from '../student-form';

type Created = { id: string; name: string; credential: Credential | null };

/** FE-1.3 create: form → one-time password (with slip) → "Add another" or "View profile". */
export function NewStudent({ options }: { options: ClassOptions }) {
  const queryClient = useQueryClient();
  const [created, setCreated] = React.useState<Created | null>(null);
  // A fresh form (new key) for "Add another".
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
            They can log in now with their Admission Number and the password you noted.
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
              <Link href={`/admin/students/${created.id}`}>View profile</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <StudentForm
        key={formKey}
        mode="create"
        options={options}
        defaultValues={EMPTY_STUDENT}
        submitLabel="Add student"
        onSubmit={async (values) => {
          const { student, temporaryPassword } = await apiClient.post<StudentWithPassword>(
            '/students',
            values,
          );
          void queryClient.invalidateQueries({ queryKey: ['students'] });
          const name = fullName(student);
          setCreated({
            id: student.id,
            name,
            credential: {
              name,
              loginIdLabel: 'Admission Number',
              loginId: student.admissionNumber,
              password: temporaryPassword,
              ...(student.currentEnrollment ? { detail: student.currentEnrollment.className } : {}),
            },
          });
        }}
      />
      <CredentialDialog
        credential={created?.credential ?? null}
        onAcknowledge={() => {
          // Drop the password from memory; keep only what the next screen needs.
          setCreated((current) => (current ? { ...current, credential: null } : null));
          requestAnimationFrame(() => headingRef.current?.focus());
        }}
      />
    </>
  );
}
