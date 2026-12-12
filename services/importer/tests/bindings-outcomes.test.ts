import { test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runImportOutcomes } from './support/import-outcomes.ts';

test('all record binding outcomes pass with production durable storage', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'bindings-outcomes-'));
  try {
    await runImportOutcomes(import.meta.dir, 'bindings', 5, { cwd });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 120_000);
