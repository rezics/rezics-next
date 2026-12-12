import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { runVndbMaterializationPublication } from './vndb-materialization-native-fixture.ts';
import { runImportOutcomes } from '../../../importer/tests/support/import-outcomes.ts';

test('all fourteen current statistic-bearing VNDB table materialization outcomes run through the real producer', async () => {
  await runImportOutcomes(import.meta.dir, 'vndb-tables', 14, {
    timeoutMs: 300_000,
    driver: resolve(import.meta.dir, 'vndb-materialization-native-fixture.ts'),
  });
}, 1_800_000);

test('ordinary VNDB CLI publishes the same durable grouped revision and licensed statistic then safely reopens', async () => {
  const r = await runVndbMaterializationPublication();
  try {
    expect(r.cli.code).toBe(0);
    expect(r.grouped.record.vn.c_votecount).toBe(2);
    expect(r.grouped.record.vn.c_average).toBe(700);
    expect(r.grouped.record.vn.alias).toBe('Harbor Sentinel');
    expect(r.grouped.revision).toBe(7);
    expect(r.publicStatistic.mean).toBe(7);
    expect(r.publicStatistic.count).toBe(2);
    expect(r.publicStatistic.licence).toBe('ODbL-1.0');
    expect(r.nativeVoteRows).toBe(0);
    expect(r.unchanged.code).toBe(0);
    expect(r.unchangedWrites).toEqual([]);
    expect(r.unsafe.code).toBe(2);
    expect(r.unsafeWrites).toEqual([]);
    expect(r.baselineAfterUnsafe).toEqual(r.baselineBeforeUnsafe);
    expect(r.originalReceiptsAfter).toEqual(r.originalReceiptsBefore);
    expect(r.unlicensedMarkers).toEqual([]);
  } finally {
    await r.close();
  }
}, 1_800_000);
