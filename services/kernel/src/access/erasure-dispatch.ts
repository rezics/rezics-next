import type { Pool } from 'pg';
import { routeOf } from '../route/route.ts';
import type { ErasureTurnOwner } from './erasure-turns.ts';

/** Both due times are part of the original erasure INSERT, including before the
 * effects frontier can deliver a tombstone. The standalone Platform dispatches
 * directly from this table. A lost return never acknowledges an operation.
 * Each lease spans only one native page or one coordinator observation. */
export async function advanceDueErasure(pool: Pool, owner: ErasureTurnOwner): Promise<boolean> {
  if (owner !== 'native' && owner !== 'coordinator') throw new TypeError('Unknown erasure scheduler');
  const due = owner === 'native' ? 'native_due' : 'coordinator_due';
  const claim = await pool.query<{ route: number; account_id: string; lease: string; version: number }>(
    `WITH candidate AS (
       SELECT route,account_id FROM access.erasure WHERE ${due}<=statement_timestamp()
       ORDER BY ${due},route,account_id LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE access.erasure e SET ${due}=statement_timestamp()+interval '30 seconds'
       FROM candidate c WHERE (e.route,e.account_id)=(c.route,c.account_id)
     RETURNING e.route,e.account_id,e.version,e.${due}::text AS lease`,
  );
  const row = claim.rows[0];
  if (!row) return false;
  if (row.version !== 1 || routeOf(row.account_id) !== row.route)
    throw new TypeError('Unknown erasure scheduling root');
  let delay: number | null;
  if (owner === 'native') {
    const { advanceNativeErasure, openNativeErasure } = await import('./erasure-native.ts');
    const progress = await openNativeErasure(pool, row.account_id);
    const result = await advanceNativeErasure(pool, progress);
    // This result is issued only after the native ACK has committed. The
    // separate shared-history owner still owes its own proof.
    delay = result === 'pending-shared-custody' ? null : result === 'advanced' ? 0 : 1;
  } else {
    const { advanceSettlement } = await import('./erasure.ts');
    const result = await advanceSettlement({ pool }, row.account_id);
    delay = result.value === 'complete' ? null : result.value === 'owners' ? 60 : 1;
  }
  // A new claimant may already own this turn. Its lease is independent of
  // the immutable progress and must never be retired by a stale caller.
  await pool.query(
    `UPDATE access.erasure SET ${due}=statement_timestamp()+$4::int*interval '1 second'
       WHERE route=$1 AND account_id=$2 AND ${due}=$3::timestamptz`,
    [row.route, row.account_id, row.lease, delay],
  );
  return true;
}
