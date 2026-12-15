import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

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
    // Parent results page (FE-6.1, ADR-0014): the token must not leak to other sites, the page
    // must not be indexed or kept by shared caches. Nginx sets the same on /r/ (BE-9).
    return Promise.resolve([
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
