import originalTypes from './original-subject-types.sql';
import type { Pool } from 'pg';
import { withBoundedReadOnlyTransaction } from '../../database/pool.ts';
import { readSnapshotPartitions } from '../../database/read-snapshot.ts';
import { partitionOf, routeOf } from '../../route/route.ts';

/** Structural type hints for captured exact originals. Label and reader authority remain query-time checks. */
export async function readOriginalSubjectTypes(
  pool: Pool,
  ids: readonly string[],
  deadline: number,
): Promise<Map<string, string>> {
  if (ids.length > 100) throw new RangeError('At most 100 Subject type keys');
  if (!ids.length) return new Map();
  const routes = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Expected a routed Subject ID');
    return route;
  });
  return withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
    await readSnapshotPartitions(client, [...new Set(routes.map(partitionOf))]);
    const rows = await originalTypes.run(client, { routes, ids: [...ids] });
    return new Map(rows.map(({ id, type }) => [id, type]));
  });
}
