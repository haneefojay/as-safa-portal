#!/usr/bin/env node
/**
 * FE-9.2 bundle budget for first-load JavaScript (gzipped). Run after `next build`:
 *
 *   node scripts/check-bundle-budget.mjs
 *
 * The build uses Turbopack, so this reads Next's own per-route manifests rather than a webpack
 * stats file: a route's first-load JS is the shared root chunks (build-manifest.json) plus every
 * client chunk its layouts, error and loading boundaries and page need
 * (`page_client-reference-manifest.js`). Each chunk is gzipped here, the way Nginx serves it.
 * For a picture of what is inside the chunks: `pnpm --filter @asafa/web analyze`.
 *
 * Budgets (open question Q32): the parent page and the website, which parents open on cheap
 * phones, are held to the roadmap's 200 KB. React and Next.js alone are about 155 KB, so pages
 * with a form (Zod, react-hook-form, the phone parser) cannot meet 200 KB without a rewrite:
 * until Haneef decides, the website's two enquiry-form pages, login and the portal get ceilings
 * just above today's sizes, so the check still catches a page that grows.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';

const PUBLIC_BUDGET_KB = 200;
const ENQUIRY_FORM_CEILING_KB = 265;
const PORTAL_CEILING_KB = 375;
/** Logged-in pages and the login form; everything else is public. */
const PORTAL = /^\/(admin|teacher|student|login|change-password)(\/|$)/;
/** Website pages with the admissions enquiry form. */
const ENQUIRY_FORM = /^\/(admissions|contact)$/;
/** Heavy by design (roadmap: the score grid and the broadsheet); reported, not held to a budget. */
const EXEMPT = [/^\/teacher\/scores\//, /\/broadsheet$/];

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextDir = path.join(webDir, '.next');
const appDir = path.join(nextDir, 'server', 'app');

function manifests(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return manifests(full);
    return name === 'page_client-reference-manifest.js' ? [full] : [];
  });
}

/** The manifest is a small script that fills `globalThis.__RSC_MANIFEST`; run it in a sandbox. */
function readManifest(file) {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  vm.runInNewContext(readFileSync(file, 'utf8'), sandbox, { timeout: 1000 });
  const [[key, manifest]] = Object.entries(sandbox.__RSC_MANIFEST ?? {});
  return { key, manifest };
}

const gzipCache = new Map();
function gzippedBytes(file) {
  if (!gzipCache.has(file)) {
    gzipCache.set(file, gzipSync(readFileSync(path.join(nextDir, file))).length);
  }
  return gzipCache.get(file);
}

/** `/(portal)/admin/[id]/page` → `/admin/[id]`. */
function routeOf(key) {
  const route = key
    .replace(/\/page$/, '')
    .split('/')
    .filter((part) => part && !/^\(.*\)$/.test(part))
    .join('/');
  return `/${route}`;
}

let buildManifest;
try {
  buildManifest = JSON.parse(readFileSync(path.join(nextDir, 'build-manifest.json'), 'utf8'));
} catch {
  console.error('No build found in apps/web/.next. Run `pnpm --filter @asafa/web build` first.');
  process.exit(2);
}
const root = buildManifest.rootMainFiles ?? [];

const rows = manifests(appDir)
  .map((file) => {
    const { key, manifest } = readManifest(file);
    const files = new Set(root);
    for (const chunks of Object.values(manifest.entryJSFiles ?? {})) {
      for (const chunk of chunks) if (chunk.endsWith('.js')) files.add(chunk);
    }
    const bytes = [...files].reduce((sum, chunk) => sum + gzippedBytes(chunk), 0);
    const route = routeOf(key);
    const budget = PORTAL.test(route)
      ? PORTAL_CEILING_KB
      : ENQUIRY_FORM.test(route)
        ? ENQUIRY_FORM_CEILING_KB
        : PUBLIC_BUDGET_KB;
    return { route, kb: bytes / 1024, budget, exempt: EXEMPT.some((re) => re.test(route)) };
  })
  .filter((row) => !row.route.startsWith('/_'))
  .sort((a, b) => b.kb - a.kb);

const over = rows.filter((row) => !row.exempt && row.kb > row.budget);
const width = Math.max(...rows.map((row) => row.route.length));
console.log(
  `First-load JS per route (gzipped). Budgets: ${PUBLIC_BUDGET_KB} KB public, ${ENQUIRY_FORM_CEILING_KB} KB enquiry form, ${PORTAL_CEILING_KB} KB portal.\n`,
);
for (const row of rows) {
  const limit = row.exempt ? 'exempt' : `of ${row.budget}`;
  const flag = !row.exempt && row.kb > row.budget ? '  OVER' : '';
  console.log(`  ${row.route.padEnd(width)}  ${row.kb.toFixed(1).padStart(6)} KB  ${limit}${flag}`);
}
if (rows.length === 0) {
  console.error('\nNo routes found: is this a production build?');
  process.exit(2);
}
if (over.length > 0) {
  console.error(`\n${over.length} route(s) over budget: ${over.map((r) => r.route).join(', ')}`);
  process.exit(1);
}
console.log(`\nAll ${rows.length} routes within budget.`);
