import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

// One .env for the whole repo (the API reads the same file). Real environments set variables.
loadEnvConfig(path.resolve(__dirname, '../..'));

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
  rewrites() {
    // In production Nginx sends /api to the API container; Next.js never proxies it.
    if (isProduction) return Promise.resolve([]);
    const target = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
    return Promise.resolve([{ source: '/api/:path*', destination: `${target}/api/:path*` }]);
  },
};

export default nextConfig;
