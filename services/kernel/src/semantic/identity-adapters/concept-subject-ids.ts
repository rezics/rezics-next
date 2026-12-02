import type { Pool } from 'pg';
import { withBoundedReadOnlyTransaction } from '../../database/pool.ts';
import { readSnapshotPartitions } from '../../database/read-snapshot.ts';
import { partitionOf, routeOf } from '../../route/route.ts';

/** Structural type hints for captured exact originals. Label and reader authority remain query-time checks. */
export async function readConceptSubjectIds(
  pool: Pool,
  ids: readonly string[],
  deadline: number,
): Promise<Set<string>> {
  if (ids.length > 100) throw new RangeError('At most 100 Concept type keys');
  if (!ids.length) return new Set();
  const routes = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Expected a routed Subject ID');
    return route;
  });
  return withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
    await readSnapshotPartitions(client, [...new Set(routes.map(partitionOf))]);
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM unnest($1::integer[], $2::uuid[]) AS requested(route,id)
       WHERE EXISTS (
         SELECT 1 FROM semantic.subject s
         WHERE s.route=requested.route AND s.subject_id=requested.id AND s.type='skos:Concept'
       )`,
      [routes, [...ids]],
    );
    return new Set(rows.map(({ id }) => id));
  });
}
