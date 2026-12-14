import { expect, test } from 'bun:test';
import { Pool, type QueryResult } from 'pg';
import {
  companionRealmDependencyReader,
  nativeRealmDependencyReader,
  realmDiscoveryDependencyReadiness,
} from '../../src/community/realm-discovery-dependencies.ts';
import { withBoundedReadConnection } from '../../src/database/pool.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('Realm readiness reuses visible writes and rebuilds for an older writer that commits later', async () => {
  const database = await openIsolatedDatabase();
  const readers = new Pool({ connectionString: database.url, max: 1 });
  const writers = new Pool({ connectionString: database.url, max: 2 });
  const censusRuns: boolean[] = [];
  readers.on('connect', (client) => {
    const query = client.query;
    client.query = ((...args: unknown[]) => {
      const pending = Reflect.apply(query, client, args);
      const input = args[0];
      const text = typeof input === 'object' && input && 'text' in input ? input.text : input;
      if (typeof text !== 'string' || !text.includes('community.realm_discovery_readiness_change')) return pending;
      return (pending as Promise<QueryResult<{ coverage: unknown }>>).then((result) => {
        censusRuns.push(result.rows[0]!.coverage !== null);
        return result;
      });
    }) as typeof client.query;
  });
  const late = await writers.connect();
  try {
    const reader = nativeRealmDependencyReader(readers);
    expect(companionRealmDependencyReader(writers, reader)).toBeUndefined();
    expect(companionRealmDependencyReader(readers, () => reader())).toBeUndefined();
    const companion = companionRealmDependencyReader(readers, reader)!;
    const paired = (n: number) =>
      withBoundedReadConnection(readers, Date.now() + 5_000, (lease) =>
        companion(lease, { text: 'SELECT $1::integer', values: [n] }),
      );
    const advance = 'UPDATE community.realm_discovery_tuple_capability SET cut=cut+1 WHERE partition_no=0';
    await late.query('BEGIN');
    // Assign the older XID before either of the visible writes to the same marker.
    await late.query('SELECT pg_current_xact_id()');
    expect((await writers.query(advance)).rowCount).toBe(1);
    const original = await realmDiscoveryDependencyReadiness(readers);
    expect(await paired(1)).toEqual({ realm: original, companion: 1 });
    expect(censusRuns).toEqual([true, false]);

    expect((await writers.query(advance)).rowCount).toBe(1);
    const { realm: newer } = await paired(2);
    expect(newer.cut).not.toBe(original.cut);
    expect(await realmDiscoveryDependencyReadiness(readers)).toEqual(newer);
    expect(censusRuns).toEqual([true, false, true, false]);

    expect((await late.query(advance)).rowCount).toBe(1);
    await late.query('COMMIT');
    const outOfOrder = await realmDiscoveryDependencyReadiness(readers);
    expect(outOfOrder.cut).not.toBe(newer.cut);
    expect(await paired(3)).toEqual({ realm: outOfOrder, companion: 3 });
    expect(censusRuns).toEqual([true, false, true, false, true, false]);
  } finally {
    try {
      await late.query('ROLLBACK');
    } finally {
      late.release();
      await Promise.all([readers.end(), writers.end()]);
      await database.close();
    }
  }
}, 40_000);
