import type { Pool } from 'pg';
import { withBoundedCommandConnection } from '../database/pool.ts';
import {
  parseMainAuthClosure,
  parseMainAuthClosureRequest,
  type MainAuthClosure,
  type MainAuthClosureReader,
  type MainAuthClosureRequest,
} from './main-auth-closure-contract.ts';
import { readLiveAuthTransfer } from './shared-history-auth.ts';
import enabled from './main-erasure-enabled.sql';

/** Platform serves one exact obligation only after permanent Main enrollment. */
export async function readMainAuthClosure(
  pool: Pool,
  request: MainAuthClosureRequest,
  deadline: number,
): Promise<MainAuthClosure | null> {
  const root = parseMainAuthClosureRequest(request);
  if (!root) throw new TypeError('Invalid Main Auth closure request');
  const enrolled = await withBoundedCommandConnection(pool, deadline, (tx) => enabled.run(tx, { partition_no: 0 }));
  if (!enrolled?.singleton) return null;
  return parseMainAuthClosure(await readLiveAuthTransfer(pool, root, deadline), root);
}

/** Keep Main-only retry SQL out of the Platform listener. */
export async function advanceMainAuthClosure(
  pool: Pool,
  read: MainAuthClosureReader,
  deadline: number,
): Promise<boolean> {
  const { dispatchMainAuthClosure } = await import('./main-auth-closure-dispatch.ts');
  return dispatchMainAuthClosure(pool, read, deadline);
}
