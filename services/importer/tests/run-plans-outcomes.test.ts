import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all bounded run-plan outcomes pass with production durable storage', async () => {
  await runImportOutcomes(import.meta.dir, 'run-plans', 22);
}, 120_000);
