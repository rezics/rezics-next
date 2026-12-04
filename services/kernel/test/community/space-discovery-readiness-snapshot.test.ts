import { expect, test } from 'bun:test';
import { Pool, type QueryResult } from 'pg';
import { spaceDiscoveryDependencyReadiness } from '../../src/community/space-discovery-dependencies.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('Space readiness reuses visible writes and rebuilds for an older writer that commits later', async () => {
  const database = await openIsolatedDatabase();
  const readers = new Pool({ connectionString: database.url, max: 1 });
  const writers = new Pool({ connectionString: database.url, max: 2 });
  const censusRuns: boolean[] = [];
  readers.on('connect', (client) => {
    const query = client.query;
    client.query = ((...args: unknown[]) => {
      const pending = Reflect.apply(query, client, args);
      if (typeof args[0] !== 'string' || !args[0].includes('community.space_discovery_readiness_change'))
        return pending;
      return (pending as Promise<QueryResult<{ coverage: unknown }>>).then((result) => {
        censusRuns.push(result.rows[0]!.coverage !== null);
        return result;
      });
    }) as typeof client.query;
  });
  const late = await writers.connect();
  try {
    const advance = 'UPDATE community.space_discovery_tuple_capability SET cut=cut+1 WHERE partition_no=0';
    await late.query('BEGIN');
    // Assign the older XID before either of the visible writes to the same marker.
    await late.query('SELECT pg_current_xact_id()');
    expect((await writers.query(advance)).rowCount).toBe(1);
    const original = await spaceDiscoveryDependencyReadiness(readers);
    expect(await spaceDiscoveryDependencyReadiness(readers)).toEqual(original);
    expect(censusRuns).toEqual([true, false]);

    expect((await writers.query(advance)).rowCount).toBe(1);
    const newer = await spaceDiscoveryDependencyReadiness(readers);
    expect(newer.cut).not.toBe(original.cut);
    expect(await spaceDiscoveryDependencyReadiness(readers)).toEqual(newer);
    expect(censusRuns).toEqual([true, false, true, false]);

    expect((await late.query(advance)).rowCount).toBe(1);
    await late.query('COMMIT');
    const outOfOrder = await spaceDiscoveryDependencyReadiness(readers);
    expect(outOfOrder.cut).not.toBe(newer.cut);
    expect(await spaceDiscoveryDependencyReadiness(readers)).toEqual(outOfOrder);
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
