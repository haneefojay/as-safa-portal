import type { PublicSchool } from '@asafa/shared';
import Link from 'next/link';
import type * as React from 'react';
import { Crest, SCHOOL_NAME } from './crest';

/**
 * Login and change-password: one centred column on white, crest on top, nothing else to distract.
 * Pages supply the heading, form and help line. The school's name, address and uploaded logo
 * come from settings (FE-4.5); without them the built-in crest and name are shown.
 */
export function AuthShell({
  school = null,
  children,
}: {
  school?: PublicSchool | null;
  children: React.ReactNode;
}) {
  const name = school?.name ?? SCHOOL_NAME;
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <main
        id="main"
        className="flex flex-1 items-start justify-center px-5 pt-12 pb-10 sm:items-center sm:py-16"
      >
        <div className="w-full max-w-[25rem]">
          <Link href="/" className="mx-auto mb-8 flex w-fit rounded-md">
            {school?.logoUrl ? (
              // A small public file the school uploads; next/image adds nothing at 56 px.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={school.logoUrl} alt={name} className="h-14 w-auto object-contain" />
            ) : (
              <Crest className="h-14" title={name} />
            )}
          </Link>
          {children}
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-small text-ink-600">
        {name}, {school?.address ?? 'Agbara-Igbesa, Ogun State'}
      </footer>
    </div>
  );
}
