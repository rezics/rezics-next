import { test } from 'bun:test';
import { runImportOutcomes } from '../../../importer/tests/support/import-outcomes.ts';

test('all real import growth outcomes pass', async () => {
  await runImportOutcomes(import.meta.dir, 'growth', 17, { timeoutMs: 300_000 });
}, 1_800_000);
