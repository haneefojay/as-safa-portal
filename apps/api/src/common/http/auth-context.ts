import { type Role } from '@asafa/shared';

/** The logged-in user, from the session (never from client input). */
export interface AuthContext {
  userId: string;
  role: Role;
  mustChangePassword: boolean;
  /** sha256 of the session ID; never the raw ID. */
  sessionHash: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express's own augmentation point
  namespace Express {
    interface Request {
      /** Set by AuthGuard. */
      auth?: AuthContext;
    }
  }
}
