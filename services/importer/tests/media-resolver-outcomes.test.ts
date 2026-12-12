import { test } from 'bun:test';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all durable cover outcomes pass with production resolver', async () => {
  await runImportOutcomes(import.meta.dir, 'media-resolver', 21, {
    driver: '../services/importer/tests/media-resolver-driver.ts',
  });
}, 120_000);
