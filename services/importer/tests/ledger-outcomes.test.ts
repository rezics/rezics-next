import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all import ledger outcomes pass with production coordinator', async () => {
  await runImportOutcomes(import.meta.dir, 'ledger', 28);
}, 120_000);
