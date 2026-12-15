/**
 * Content-Security-Policy (ADR-0022, BE-9.4).
 *
 * - Dynamic routes (portal, login, change password, parent page) get a fresh nonce per request
 *   from `proxy.ts`: only scripts Next.js renders with that nonce run (`'strict-dynamic'` lets
 *   them load their own chunks). Injected markup cannot run script.
 * - The public website pages are cached (ISR), so they cannot carry a per-request nonce; they get
 *   a static policy from `next.config.ts` that still allows only this origin's scripts plus
 *   Next.js's inline bootstrap, and nothing from other sites.
 *
 * Everything the app loads is same-origin: fonts are self-hosted by next/font, images and files
 * come from /api, and there are no third-party scripts, frames or analytics.
 */

/** Routes that get the nonce policy; also the proxy's matcher. Keep the two in step. */
export const NONCE_ROUTES = [
  '/admin',
  '/teacher',
  '/student',
  '/change-password',
  '/login',
  '/r',
] as const;

export function usesNonce(pathname: string): boolean {
  return NONCE_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** Base64 of 16 random bytes; Edge and Node both have Web Crypto. */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

interface Options {
  /** A per-request nonce, or null for the static website policy. */
  nonce: string | null;
  /** `next dev` evaluates code for fast refresh, which needs 'unsafe-eval'. */
  dev: boolean;
}

export function contentSecurityPolicy({ nonce, dev }: Options): string {
  const script = nonce ? [`'nonce-${nonce}'`, "'strict-dynamic'"] : ["'self'", "'unsafe-inline'"];
  if (dev) script.push("'unsafe-eval'");
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': script,
    // React style attributes and Next.js's font CSS are inline.
    'style-src': ["'self'", "'unsafe-inline'"],
    // blob: previews a photo or logo before upload; data: for small inline images.
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    'connect-src': dev ? ["'self'", 'ws:'] : ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}
