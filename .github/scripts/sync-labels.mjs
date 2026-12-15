#!/usr/bin/env node
// Creates or updates the UAT labels in .github/labels.json on the GitHub repository (FE-9.3).
// Uses the GitHub CLI (`gh`, logged in). Shows what it would do unless --apply is given:
//   node .github/scripts/sync-labels.mjs            # dry run
//   node .github/scripts/sync-labels.mjs --apply    # create and update labels
// Labels that are not in the file are left alone.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const REPO = process.env.GITHUB_REPOSITORY ?? 'haneefojay/as-safa-portal';
const apply = process.argv.includes('--apply');
const wanted = JSON.parse(readFileSync(new URL('../labels.json', import.meta.url), 'utf8'));

function gh(args) {
  return execFileSync('gh', ['api', ...args], { encoding: 'utf8' });
}

const existing = new Map();
for (let page = 1; ; page++) {
  const batch = JSON.parse(gh([`repos/${REPO}/labels?per_page=100&page=${page}`]));
  for (const label of batch) existing.set(label.name.toLowerCase(), label);
  if (batch.length < 100) break;
}

for (const label of wanted) {
  const current = existing.get(label.name.toLowerCase());
  const fields = ['-f', `color=${label.color}`, '-f', `description=${label.description}`];
  if (!current) {
    console.log(`create  ${label.name}`);
    if (apply) gh(['-X', 'POST', `repos/${REPO}/labels`, '-f', `name=${label.name}`, ...fields]);
  } else if (current.color !== label.color || (current.description ?? '') !== label.description) {
    console.log(`update  ${label.name}`);
    if (apply) {
      gh(['-X', 'PATCH', `repos/${REPO}/labels/${encodeURIComponent(current.name)}`, ...fields]);
    }
  } else {
    console.log(`ok      ${label.name}`);
  }
}
if (!apply) console.log('\nDry run. Run again with --apply to make these changes.');
