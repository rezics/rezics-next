import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all bounded HTTP outcomes pass with production fetch', async () => {
  await runImportOutcomes(import.meta.dir, 'http-bounds', 19);
}, 120_000);
