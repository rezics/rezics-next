import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { routeOf } from '../route/contract.ts';
import { nativeErasureAcknowledged } from './erasure-native.ts';
import { withBoundedCommandConnection, withConnection } from '../database/pool.ts';
import { within } from './deadline.ts';
import {
  MAIN_ERASURE_OWNERS,
  parseMainErasureEvidence,
  type MainErasureBarrier,
  type MainErasureEvidence,
  type MainErasureSender,
} from './main-erasure-contract.ts';
import { barrierKey, erasureTransaction } from './main-erasure-store.ts';
import lock from './main-erasure-lock.sql';
import observe from './main-erasure-observe.sql';
import claim from './main-erasure-claim.sql';
import sent from './main-erasure-sent.sql';
import delivered from './main-erasure-delivered.sql';

/** A single account-home lock spans the full observation. A native acknowledgement
 * is mandatory even for an unused product. Main's own shared-history ACK must come
 * through its original native verification just like every other owner's record. */
export function readObservation(
  pool: Pool,
  barrier: MainErasureBarrier,
  deadline: number,
): Promise<MainErasureEvidence | null> {
  const input = barrierKey(barrier);
  return erasureTransaction(pool, deadline, async (client) => {
    const root = await lock.run(client, input);
    if (!root?.workflowUntil) return null;
    const record = await observe.run(client, {
      route: input.route,
      account_id: input.account_id,
      participants: [...MAIN_ERASURE_OWNERS],
    });
    if (!record) return null;
    const evidence = parseMainErasureEvidence({
      route: input.route,
      accountId: input.account_id,
      version: input.version,
      at: root.at,
      receiptId: root.receiptId,
      minimumAuthnEpoch: root.minimumAuthnEpoch,
      workflowUntil: root.workflowUntil,
      revision: record.revision,
      lateItems: record.lateItems,
      outcomes: record.outcomes,
    });
    // Keep invalidation independent of a blocked local consumer.
    if (evidence && !evidence.lateItems && !(await nativeErasureAcknowledged(client, evidence))) return null;
    return evidence;
  });
}

/** No connection crosses the network. A lost reply, an interrupted claim or a
 * failed observation leaves one retry. New resolutions invalidate the token
 * before they commit, so an older reply can never consume a newer delivery. */
export async function dispatchMainErasure(
  pool: Pool,
  send: MainErasureSender,
  deadline: number,
): Promise<'idle' | 'pending' | 'delivered'> {
  const item = await withBoundedCommandConnection(pool, deadline, (client) => claim.run(client, {}));
  if (!item) return 'idle';
  const evidence = await readObservation(pool, item, deadline);
  if (!evidence || (await within(deadline, () => send(evidence, deadline))) !== true) return 'pending';
  const values = nativeQueryValues(sent, {
    route: item.route,
    account_id: item.accountId,
    token: item.token,
    revision: BigInt(evidence.revision),
    late_items: evidence.lateItems,
  });
  const result = await withBoundedCommandConnection(pool, deadline, (client) => client.query(sent.sql, values));
  return result.rowCount === 1 ? 'delivered' : 'pending';
}

/** Only a projected deletion can end its local coordinator this way. The
 * durable delivery queue owns subsequent revisions even after DBOS retires. */
export async function mainErasureDelivered(pool: Pool, accountId: string) {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid Main erasure route');
  return withConnection(pool, async (client) => !!(await delivered.run(client, { route, account_id: accountId })));
}
