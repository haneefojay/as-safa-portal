// Marks dist/esm as ES modules with no side effects, for the web bundler (see tsconfig.esm.json).
import { writeFileSync } from 'node:fs';

writeFileSync(
  new URL('../dist/esm/package.json', import.meta.url),
  `${JSON.stringify({ type: 'module', sideEffects: false }, null, 2)}\n`,
);
