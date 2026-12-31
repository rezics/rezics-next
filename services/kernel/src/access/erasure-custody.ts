import type { PoolClient } from 'pg';
import type { HistoryBarrier } from '../history/contract/index.ts';

export type VerifyRatingErasure = (
  tx: PoolClient,
  accountId: string,
  source: 'native-access',
) => Promise<{ done: boolean }>;

type Custody = {
  lockHistorySdkCoverage(
    tx: PoolClient,
    barrier: HistoryBarrier,
    partition: number,
    epoch: number,
  ): Promise<{ state: 'covered'; cut: string } | { state: 'pending'; gap: string }>;
  verifyRatingErasureDone?: VerifyRatingErasure;
};
let installed: Custody | undefined;

/** Main owns Rating. Both Main and standalone Platform have a real SDK store. */
export function installAccessErasureCustody(ports: Custody) {
  if (
    installed &&
    (installed.lockHistorySdkCoverage !== ports.lockHistorySdkCoverage ||
      (installed.verifyRatingErasureDone &&
        ports.verifyRatingErasureDone &&
        installed.verifyRatingErasureDone !== ports.verifyRatingErasureDone))
  )
    throw new Error('Access erasure custody owner changed');
  installed = Object.freeze({ ...installed, ...ports });
}

export async function lockPlatformCounterCustody(tx: PoolClient, barrier: HistoryBarrier, epoch: number) {
  if (!installed) return false;
  const evidence = await installed.lockHistorySdkCoverage(tx, barrier, 0, epoch);
  return evidence.state === 'covered' && Buffer.byteLength(evidence.cut) > 0 && Buffer.byteLength(evidence.cut) <= 256;
}

export async function lockMainCounterCustody(tx: PoolClient, accountId: string) {
  if (!installed?.verifyRatingErasureDone) return false;
  return (await installed.verifyRatingErasureDone(tx, accountId, 'native-access')).done;
}
