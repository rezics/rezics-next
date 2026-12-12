#!/usr/bin/env bun
/** Executability check only: missing-driver failures are never product acceptance. */
import { fileURLToPath } from 'node:url';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

// Bangumi has a default driver and runs in packages/conversion/tests/bangumi-outcomes.test.ts.
const sources = [
  ['vndb', 'IMPORT_VNDB_DRIVER'],
  ['open-library', 'IMPORT_OPEN_LIBRARY_DRIVER'],
  ['wikidata', 'IMPORT_WIKIDATA_DRIVER'],
] as const;

const results: { source: string; code: number }[] = [];
for (const [source, variable] of sources) {
  const suite = fileURLToPath(new URL(`../imports-${source}.test.ts`, import.meta.url));
  const code = await verifyOutcomeSuite([
    suite,
    variable,
    `${variable} is required: bind the production ${source} converter`,
  ]);
  results.push({ source, code });
}

if (results.length !== 3 || results.some((result) => result.code !== 0)) {
  console.error('Import source specification verifier FAIL: all three missing-driver verifiers must pass.', results);
  process.exitCode = 1;
} else {
  console.log(
    'Import source specification verifier PASS: 3/3 missing-driver verifiers passed. Product acceptance remains RED without real drivers.',
  );
}
