import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all public importer transport outcomes pass with generated client', async () => {
  await runImportOutcomes(import.meta.dir, 'transport', 30);
}, 120_000);
