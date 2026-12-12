import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all bounded reader outcomes pass with production parser', async () => {
  await runImportOutcomes(import.meta.dir, 'reader-bounds', 9);
}, 120_000);
