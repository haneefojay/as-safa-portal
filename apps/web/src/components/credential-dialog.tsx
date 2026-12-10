'use client';

import { Printer } from 'lucide-react';
import { createPortal } from 'react-dom';
import { OneTimeSecret } from '@/components/one-time-secret';
import { useSchool } from '@/components/providers/school-provider';
import { SCHOOL_NAME } from '@/components/shells/crest';
import { SchoolLogo } from '@/components/shells/school-logo';
import { Button } from '@/components/ui/button';

export type Credential = {
  /** "Aisha Bello" */
  name: string;
  /** What the Login ID is called for this person: "Admission Number", "Teacher ID", "Username". */
  loginIdLabel: string;
  loginId: string;
  password: string;
  /** One more line on the slip, e.g. the class. */
  detail?: string;
};

type CredentialDialogProps = {
  credential: Credential | null;
  /** Only after "I have noted it": the password is gone after this. */
  onAcknowledge: () => void;
};

/**
 * The one-time password after creating, resetting or restoring an account (FE-1.3 to FE-1.5):
 * shown large with Copy, plus "Print slip" for a small paper slip to hand to the person.
 */
export function CredentialDialog({ credential, onAcknowledge }: CredentialDialogProps) {
  return (
    <>
      <OneTimeSecret
        open={credential !== null}
        title={credential ? `Password for ${credential.name}` : 'Password'}
        description={
          credential ? (
            <p>
              {credential.loginIdLabel} (Login ID):{' '}
              <span className="font-semibold text-ink-900">{credential.loginId}</span>
            </p>
          ) : null
        }
        secret={credential?.password ?? ''}
        onAcknowledge={onAcknowledge}
        actions={
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print slip
          </Button>
        }
      />
      {credential ? <CredentialSlip credential={credential} /> : null}
    </>
  );
}

/**
 * Print-only slip, placed straight in <body> so print CSS can hide everything else
 * (globals.css, `[data-print-slip]`). Never on screen.
 */
function CredentialSlip({ credential }: { credential: Credential }) {
  const school = useSchool();
  // Only rendered after a client-side action (never on the server), so the document exists.
  if (typeof document === 'undefined') return null;
  const origin = window.location.origin;

  return createPortal(
    <div data-print-slip className="hidden text-black print:block" aria-hidden="true">
      <div className="max-w-[90mm] border border-black p-5">
        <div className="flex items-center gap-3">
          <SchoolLogo logoUrl={school?.logoUrl} className="h-10 max-w-24" />
          <div>
            <p className="font-bold">{school?.name ?? SCHOOL_NAME}</p>
            <p className="text-small">Portal login details</p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-body">
          <dt>Name</dt>
          <dd className="font-semibold">{credential.name}</dd>
          {credential.detail ? (
            <>
              <dt>Class</dt>
              <dd className="font-semibold">{credential.detail}</dd>
            </>
          ) : null}
          <dt>Login ID</dt>
          <dd className="font-mono font-semibold">{credential.loginId}</dd>
          <dt>Password</dt>
          <dd className="font-mono text-h2 font-bold tracking-[0.15em]">{credential.password}</dd>
          <dt>Log in at</dt>
          <dd>{origin}/login</dd>
        </dl>
        <p className="mt-4 text-small">
          You will choose your own password the first time you log in. Keep this slip private.
        </p>
      </div>
    </div>,
    document.body,
  );
}
