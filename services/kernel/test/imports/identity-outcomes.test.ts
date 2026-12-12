import { test } from 'bun:test';
import '../support/native-history-composition.ts';
import { runImportOutcomes } from '../../../importer/tests/support/import-outcomes.ts';

test('all real identity fixture outcomes pass', async () => {
  await runImportOutcomes(import.meta.dir, 'identity', 8, { timeoutMs: 120_000 });
}, 600_000);
