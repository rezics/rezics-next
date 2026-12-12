import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('the dump-reader outcome suite passes with production readers', async () => {
  await runImportOutcomes(import.meta.dir, 'dumps', 22);
}, 120_000);
