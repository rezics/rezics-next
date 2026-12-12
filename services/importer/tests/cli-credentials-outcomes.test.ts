import { test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all importer CLI credential outcomes pass with the real CLI', async () => {
  // Keep the credential checks on real SQLite files without charging disk flush latency to token renewal.
  const directory = await mkdtemp('/dev/shm/importer-credentials-');
  try {
    await runImportOutcomes(import.meta.dir, 'cli-credentials', 9, { cwd: import.meta.dir, tmpdir: directory });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
