'use client';

import * as React from 'react';
import type { SchoolBrand } from '@/components/shells/school-logo';

const SchoolContext = React.createContext<SchoolBrand>(null);

/**
 * The school's name and uploaded logo (`GET /public/school`), loaded by the portal layout on the
 * server. Everything in the portal that shows the school reads it from here, so a new logo saved
 * in Settings (which refreshes the route) appears everywhere at once.
 */
export function SchoolProvider({
  school,
  children,
}: {
  school: SchoolBrand;
  children: React.ReactNode;
}) {
  return <SchoolContext value={school}>{children}</SchoolContext>;
}

/** Null outside the portal or when the API could not be reached: show the built-in crest and name. */
export function useSchool(): SchoolBrand {
  return React.use(SchoolContext);
}
