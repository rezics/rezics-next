import { test } from 'bun:test';
import { runImportOutcomes } from '../../../importer/tests/support/import-outcomes.ts';

test('all real importer public API outcomes pass', async () => {
  await runImportOutcomes(import.meta.dir, 'api', 23, {
    timeoutMs: 300_000,
    requiredCases: [
      'changed records and converter revisions append proposals while community adoption survives',
      'takedown fences survive unchanged refresh payload changes restart and reconversion',
      'cover fences prevent reimport on unchanged and changed refresh and hide later disclosures',
    ],
  });
}, 1_800_000);
