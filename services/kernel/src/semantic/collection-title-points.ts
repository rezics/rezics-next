import type { Pool } from 'pg';
import { currentReadSnapshot, readLifetimeOptions } from '../access/read-snapshot.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { hasPretransactionReadSession, withBoundedReadConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import points from './collection-title-points.sql';

const maxBytes = 8192;

function incomplete(): never {
  throw new Error('Incomplete Collection terminal title observation');
}

/** The worker must finish its database work before contacting the external normalizer. */
export function requireCollectionTitleRead(pool: Pool, deadline: number) {
  if (
    !Number.isSafeInteger(deadline) ||
    Date.now() >= deadline ||
    currentReadSnapshot(pool) ||
    hasPretransactionReadSession(pool)
  )
    incomplete();
}

/** One fresh structural observation. The Collection owner separately fences
 * the membership generation and changes across all batches. */
export async function readCollectionTitlePoints(
  pool: Pool,
  terminals: readonly string[],
  deadline: number,
): Promise<readonly (string | null)[]> {
  requireCollectionTitleRead(pool, deadline);
  if (terminals.length > 100) incomplete();
  if (!terminals.length) return [];
  const ids = [...terminals];
  const routes = ids.map((id) => routeOf(id) ?? incomplete());
  const rows = await withBoundedReadConnection(
    pool,
    deadline,
    (client) => {
      if (client.getTransactionStatus() !== 'I') incomplete();
      return nativeSourceQuery(client, points, { routes, terminals: ids, max_bytes: maxBytes });
    },
    readLifetimeOptions,
  );
  if (rows.length !== ids.length) incomplete();
  return rows.map(({ id, visibility, title }, i) => {
    if (id !== ids[i]) incomplete();
    if (visibility === 'hidden' || visibility === 'taken_down') return null;
    if (visibility !== 'visible') incomplete();
    if (title !== null && (typeof title !== 'string' || !title.isWellFormed() || Buffer.byteLength(title) > maxBytes))
      incomplete();
    return title;
  });
}
