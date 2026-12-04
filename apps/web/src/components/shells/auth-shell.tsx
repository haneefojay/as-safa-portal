import Link from 'next/link';
import type * as React from 'react';
import { Crest, SCHOOL_NAME } from './crest';

/** Login and change-password: centred card with the crest, nothing else to distract. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col border-t-2 border-brand-600 bg-canvas">
      <main id="main" className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
        <div className="w-full max-w-[25rem]">
          <Link
            href="/"
            className="mb-6 flex items-center justify-center gap-3 rounded-md text-ink-900"
          >
            <Crest className="h-12" />
            <span className="text-h3">{SCHOOL_NAME}</span>
          </Link>
          <div className="rounded-lg border border-line bg-paper p-5 shadow-1 sm:p-8">
            {children}
          </div>
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-small text-ink-600">
        Agbara-Igbesa, Ogun State
      </footer>
    </div>
  );
}
