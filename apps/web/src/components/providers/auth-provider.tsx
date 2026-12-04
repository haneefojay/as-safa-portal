'use client';

import type { MeResponse } from '@asafa/shared';
import * as React from 'react';

const AuthContext = React.createContext<MeResponse | null>(null);

/** The logged-in user from `GET /auth/me`, fetched once by the portal layout on the server. */
export function AuthProvider({ me, children }: { me: MeResponse; children: React.ReactNode }) {
  return <AuthContext value={me}>{children}</AuthContext>;
}

export function useAuth(): MeResponse {
  const me = React.use(AuthContext);
  if (!me) throw new Error('useAuth must be used inside the portal (AuthProvider).');
  return me;
}
