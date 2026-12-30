import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { partitionOf } from '../route/contract.ts';
import { within } from './deadline.ts';
import {
  parseMainAuthClosure,
  parseMainAuthClosureRequest,
  type MainAuthClosureReader,
} from './main-auth-closure-contract.ts';
import { erasureTransaction } from './main-erasure-store.ts';
import { createAuthHistoryProofBindings, receiveLiveAuthTransfer } from './shared-history-auth.ts';
import claim from './main-auth-closure-claim.sql';
import finish from './main-auth-closure-finish.sql';
import initializeSource from './restore-initialize.sql';

/** A claim advances one indexed due key before any remote work. Pending evidence,
 * a lost response or a crash leaves it due again without blocking its neighbors. */
export async function dispatchMainAuthClosure(pool: Pool, read: MainAuthClosureReader, deadline: number) {
  const item = await withBoundedCommandConnection(pool, deadline, (tx) => claim.run(tx, {}));
  if (!item) return false;
  const { token, initialized, ...input } = item;
  const root = parseMainAuthClosureRequest(input);
  if (!root) throw new Error('Missing original Main Auth obligation');
  const { route, accountId, version, at } = root;
  // Initialize at most one native page. Ordinary retries need no exclusive
  // home lock. Registration still independently checks current Source lineage.
  if (!initialized) {
    const source = await withBoundedCommandConnection(pool, deadline, (tx) =>
      initializeSource.run(tx, { partition_no: partitionOf(route) }),
    );
    if (!source?.ready) return true;
  }
  const registration = await createAuthHistoryProofBindings(pool).registerAuthReceivingClosure({
    barrier: { accountId, version, at },
    deadline,
  });
  if (registration.state !== 'bound') return true;
  const reply = await within(deadline, () => read(Object.freeze(root), deadline));
  if (!reply) return true;
  const transfer = parseMainAuthClosure(reply, root);
  if (!transfer) throw new Error('Mismatched Platform Auth receipt');
  await erasureTransaction(pool, deadline, async (tx) => {
    if (!(await receiveLiveAuthTransfer(tx, registration.binding, transfer))) return;
    const values = nativeQueryValues(finish, { route, account_id: accountId, token });
    if ((await tx.query(finish.sql, values)).rowCount !== 1) throw new Error('Main Auth retry replaced');
  });
  return true;
}
