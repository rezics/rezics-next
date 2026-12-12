import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all streaming archive outcomes pass with production reader', async () => {
  await runImportOutcomes(import.meta.dir, 'archive', 22);
}, 120_000);
