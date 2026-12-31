import type { Pool } from 'pg';
import { jsonObjectParameter } from '../database/json.ts';
import { barrierKey, erasureTransaction } from './main-erasure-store.ts';
import {
  parseMainErasureEvidence,
  type MainErasureBarrier,
  type MainErasureEvidence,
  type MainErasureSender,
} from './main-erasure-contract.ts';
import enable from './main-erasure-enable.sql';
import enabled from './main-erasure-enabled.sql';
import lock from './main-erasure-lock.sql';
import receive from './main-erasure-receive.sql';

/** Called only by the private listener after verifying the Platform installation.
 * Once Main can hold data, stopping the listener cannot lift its obligations. */
export async function enableMainErasureReceiving(pool: Pool, deadline: number): Promise<void> {
  return erasureTransaction(pool, deadline, async (client) => {
    await enable.run(client, { partition_no: 0 });
    if (!(await enabled.run(client, { partition_no: 0 }))?.singleton)
      throw new Error('Expected a Platform erasure receiver');
  });
}

/** A late copy withholds positive proof. Worker delivery also propagates
 * negative observations so Platform can mark an earlier receipt pending. */
export async function readMainErasureEvidence(pool: Pool, barrier: MainErasureBarrier, deadline: number) {
  const { readObservation } = await import('./main-erasure-dispatch.ts');
  const evidence = await readObservation(pool, barrier, deadline);
  return evidence?.lateItems === false ? evidence : null;
}

/** Platform accepts only complete observations of its own immutable barrier.
 * Current local Auth, Access and History checks remain with their native owners. */
export async function receiveMainErasureEvidence(
  pool: Pool,
  evidence: MainErasureEvidence,
  deadline: number,
): Promise<true> {
  const parsed = parseMainErasureEvidence(evidence);
  if (!parsed) throw new TypeError('Invalid Main erasure evidence');
  const input = barrierKey(parsed);
  const outcomes = jsonObjectParameter(parsed.outcomes);
  return erasureTransaction(pool, deadline, async (client) => {
    if (!(await enabled.run(client, { partition_no: 0 }))?.singleton)
      throw new Error('Main erasure receiver unavailable');
    const root = await lock.run(client, input);
    if (!root || root.receiptId !== parsed.receiptId || root.minimumAuthnEpoch !== parsed.minimumAuthnEpoch)
      throw new Error('Main erasure source mismatch');
    await receive.run(client, {
      ...input,
      receipt_id: parsed.receiptId,
      floor: BigInt(parsed.minimumAuthnEpoch),
      workflow_until: BigInt(parsed.workflowUntil),
      revision: BigInt(parsed.revision),
      late_items: parsed.lateItems,
      outcomes,
    });
    return true as const;
  });
}

/** Keep Main's dispatch table and its SQL out of the Platform listener. */
export async function advanceMainErasure(
  pool: Pool,
  send: MainErasureSender,
  deadline: number,
): Promise<'idle' | 'pending' | 'delivered'> {
  const { dispatchMainErasure } = await import('./main-erasure-dispatch.ts');
  return dispatchMainErasure(pool, send, deadline);
}
