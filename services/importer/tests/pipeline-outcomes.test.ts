import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all importer pipeline outcomes pass with the real importer', async () => {
  await runImportOutcomes(import.meta.dir, 'pipeline', 14);
}, 120_000);
