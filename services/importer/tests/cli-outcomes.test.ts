import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all import CLI outcomes pass with real source pipeline', async () => {
  await runImportOutcomes(import.meta.dir, 'cli', 13);
}, 120_000);
