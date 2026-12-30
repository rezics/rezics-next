import type { AuthErasureBarrier, AuthErasureObligation } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import type { MainErasureEvidence } from './main-erasure-contract.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { authErasureTransaction } from './auth-erasure-obligations.ts';
import { acknowledgeErasure, ERASURE_PARTICIPANTS, readErasureStatus, type ErasureOutcome } from './erasure.ts';
import { advanceNativeErasure, NATIVE_ERASURE_GROUPS, openNativeErasure } from './erasure-native.ts';
import { withErasureStatusReadSnapshot } from './erasure-status-read-connection.ts';
import { prepareCurrentAuthReceivingClosure, verifyCurrentAuthReceivingClosure } from './shared-history-auth.ts';
import observe from './restore-erasure.sql';
import nativeProgress from './restore-native-progress.sql';
import initialize from './restore-initialize.sql';

/** Initialize one original source page, including an empty exercise home.
 * Main and Platform ordinals and source generations are not interchangeable. */
export function initializeRestoredHome(pool: Pool, partition: number, deadline: number) {
  return authErasureTransaction(
    pool,
    deadline,
    async (tx) => (await initialize.run(tx, { partition_no: partition }))?.ready === true,
  );
}

export async function advanceRestoredAccess(pool: Pool, accountId: string) {
  return advanceNativeErasure(pool, await openNativeErasure(pool, accountId));
}

/** Access owns copy inventory on both stores. Its local ACK never substitutes
 * for the receiving store's own progress or the signed image-specific proof. */
export function verifyRestoredAccess(pool: Pool, obligation: AuthErasureObligation, deadline: number) {
  const { route, accountId, version, at } = obligation;
  return withErasureStatusReadSnapshot(
    pool,
    deadline,
    async (client) =>
      (
        await nativeSourceQuery(client, nativeProgress, {
          route,
          account_id: accountId,
          version,
          at,
          phase: NATIVE_ERASURE_GROUPS().length,
        })
      )?.complete === true,
  );
}

/** Only after both the private Auth producer and the current custody installer.
 * Re-lock the exact native receipt inside the original ACK transaction. */
export async function acknowledgeRestoredAuth(
  pool: Pool,
  barrier: AuthErasureBarrier,
  outcome: ErasureOutcome,
  deadline: number,
) {
  const current = await prepareCurrentAuthReceivingClosure({ pool }, barrier, { deadline });
  if (!current) return false;
  await acknowledgeErasure(
    {
      pool,
      deadline,
      async verify(tx) {
        if (!(await verifyCurrentAuthReceivingClosure(tx, barrier, current)))
          throw new Error('Auth receiving proof changed before acknowledgement');
      },
    },
    { accountId: barrier.accountId, participant: 'auth', outcome },
  );
  return true;
}

/** Every signed outcome must also be present on the actual restored Platform.
 * completed_at alone may predate a late copy or the replayed frontier. */
export async function verifyRestoredErasure(
  pool: Pool,
  obligation: AuthErasureObligation,
  outcomes: Readonly<Record<string, { outcome: ErasureOutcome }>>,
  main: MainErasureEvidence,
  deadline: number,
) {
  const { route, accountId, version, at, receiptId, minimumAuthnEpoch, ordinal } = obligation;
  const history = outcomes['shared-history']?.outcome;
  if (version !== 1 || !history || !(await verifyRestoredAccess(pool, obligation, deadline))) return false;
  const current = await prepareCurrentAuthReceivingClosure({ pool }, { accountId, version, at }, { deadline });
  if (!current) return false;
  return withErasureStatusReadSnapshot(pool, deadline, async (client) => {
    const row = await nativeSourceQuery(client, observe, {
      route,
      account_id: accountId,
      version,
      at,
      receipt_id: receiptId,
      floor: BigInt(minimumAuthnEpoch),
      ordinal: BigInt(ordinal),
      platform_history: history,
      revision: BigInt(main.revision),
      workflow_until: BigInt(main.workflowUntil),
      outcomes: jsonParameter(main.outcomes),
    });
    if (!row?.complete) return false;
    const status = await readErasureStatus(client, accountId);
    return (
      status?.state === 'complete' &&
      status.version === version &&
      !status.outstanding.lateItems &&
      !status.outstanding.effectsFrontier &&
      ERASURE_PARTICIPANTS[1].every((name) => {
        const result = status.participants[name];
        const expected =
          name === 'shared-history' && main.outcomes['shared-history'].outcome === 'erased'
            ? 'erased'
            : outcomes[name]?.outcome;
        return (
          result &&
          result.outcome !== 'pending' &&
          result.outcome === expected &&
          result.retained.every((item) => item.resolvedAt !== null)
        );
      })
    );
  });
}
