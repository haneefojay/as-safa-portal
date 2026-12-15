import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';
import { contentSecurityPolicy } from './src/lib/csp';

// One .env for the whole repo (the API reads the same file). Real environments set variables.
// `forceReload`: Next.js has already loaded (the empty) apps/web env by now, and @next/env
// returns that cached result otherwise, so the server render never saw API_INTERNAL_URL.
loadEnvConfig(
  path.resolve(__dirname, '../..'),
  process.env.NODE_ENV !== 'production',
  console,
  true,
);

const isProduction = process.env.NODE_ENV === 'production';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  poweredByHeader: false,
  // The repo's own AGENTS.md is the one guide for agents; stop `next dev` writing another.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // `*.dev.tsx` pages (the /dev/* design pages) exist only outside production builds.
  pageExtensions: isProduction ? ['tsx', 'ts'] : ['dev.tsx', 'tsx', 'ts'],
  transpilePackages: ['@asafa/shared'],
  // The browser gets @asafa/shared from its ES module build (dist/esm), not the CommonJS one the
  // API uses: CommonJS cannot be tree-shaken, and every page carried all of it (every schema, the
  // phone library and the common-password list) whatever it imported (FE-9.2).
  // Production builds only: `next dev` keeps the CommonJS build, which `pnpm dev` rebuilds on save.
  turbopack: isProduction
    ? { resolveAlias: { '@asafa/shared': '../../packages/shared/dist/esm/index.js' } }
    : {},
  headers() {
    return Promise.resolve([
      // BE-9.4: the usual headers, for wherever the app runs (Nginx sets the same in production
      // and hides these copies, so each is sent once).
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      // ADR-0022: the cached website pages get a static CSP; the dynamic routes get a nonce
      // policy from proxy.ts instead (keep this list in step with NONCE_ROUTES).
      {
        source: '/((?!admin|teacher|student|change-password|login|r/|api/|_next/).*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: contentSecurityPolicy({ nonce: null, dev: !isProduction }),
          },
        ],
      },
      // Parent results page (FE-6.1, ADR-0014): the token must not leak to other sites, the page
      // must not be indexed or kept by shared caches. Nginx sets the same on /r/ (BE-9).
      {
        source: '/r/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
    ]);
  },
  rewrites() {
    // In production Nginx sends /api to the API container; Next.js never proxies it. The
    // Playwright job has no Nginx, so its production build opts in with PROXY_API=true.
    if (isProduction && process.env.PROXY_API !== 'true') return Promise.resolve([]);
    const target = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
    return Promise.resolve([{ source: '/api/:path*', destination: `${target}/api/:path*` }]);
  },
};

export default nextConfig;
