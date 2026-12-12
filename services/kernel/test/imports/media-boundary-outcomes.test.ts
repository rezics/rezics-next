import { test } from 'bun:test';
import { runImportOutcomes } from '../../../importer/tests/support/import-outcomes.ts';

test('all real imported media boundary outcomes pass', async () => {
  await runImportOutcomes(import.meta.dir, 'media-boundary', 14, { timeoutMs: 120_000 });
}, 600_000);
