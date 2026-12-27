import type { Pool } from 'pg';
import { currentReadSnapshot, readLifetimeOptions } from '../access/read-snapshot.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { hasPretransactionReadSession, withBoundedReadConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import points from './collection-title-points.sql';

export const MAX_COLLECTION_TITLE_BYTES = 8192;

export type CollectionTitlePoint =
  | Readonly<{ kind: 'withheld' }>
  | Readonly<{ kind: 'visible'; title: string | null }>;

/** A completed native observation lost its title authority. Transport failures
 * and expired checkouts never establish that distinction. */
export class CollectionTitlePointMissing extends Error {}
function missing(): never {
  throw new CollectionTitlePointMissing('Incomplete Collection terminal title observation');
}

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
): Promise<readonly CollectionTitlePoint[]> {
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
      return nativeSourceQuery(client, points, { routes, terminals: ids, max_bytes: MAX_COLLECTION_TITLE_BYTES });
    },
    readLifetimeOptions,
  );
  requireCollectionTitleRead(pool, deadline);
  if (rows.length !== ids.length) missing();
  return rows.map(({ id, visibility, title }, i): CollectionTitlePoint => {
    if (id !== ids[i]) missing();
    if (visibility === 'hidden' || visibility === 'taken_down') return { kind: 'withheld' };
    if (visibility !== 'visible') missing();
    if (
      title !== null &&
      (typeof title !== 'string' || !title.isWellFormed() || Buffer.byteLength(title) > MAX_COLLECTION_TITLE_BYTES)
    )
      missing();
    return { kind: 'visible', title };
  });
}
