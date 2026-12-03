import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function readVersion(): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  try {
    // src/ and dist/ are both one level below apps/api/package.json.
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

/** API version from package.json, or APP_VERSION (set by the Docker build to the git SHA). */
export const APP_VERSION = readVersion();
