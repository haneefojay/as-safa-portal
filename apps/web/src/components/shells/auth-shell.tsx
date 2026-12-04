import Link from 'next/link';
import type * as React from 'react';
import { Crest, SCHOOL_NAME } from './crest';

/**
 * Login and change-password: one centred column on white, crest on top, nothing else to distract.
 * Pages supply the heading, form and help line.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <main
        id="main"
        className="flex flex-1 items-start justify-center px-5 pt-12 pb-10 sm:items-center sm:py-16"
      >
        <div className="w-full max-w-[25rem]">
          <Link href="/" className="mx-auto mb-8 flex w-fit rounded-md">
            <Crest className="h-14" title={SCHOOL_NAME} />
          </Link>
          {children}
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-small text-ink-600">
        {SCHOOL_NAME}, Agbara-Igbesa, Ogun State
      </footer>
    </div>
  );
}
