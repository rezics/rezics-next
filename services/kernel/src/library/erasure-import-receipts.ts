import type { PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import released from './erasure-import-receipts.sql';

/** All four list importers may reconcile the same vote receipt on retry.
 * The voter owns the original receipt. Hold the irreversible shelf and account
 * fences on that home while observing the import headers and parsed-row roots. */
export async function lockRatingImportRelease(tx: Pick<PoolClient, 'query'>, voterId: string): Promise<boolean> {
  const route = routeOf(voterId);
  if (route === null) return false;
  return !!(await released.run(tx, { route, account_id: voterId }));
}
