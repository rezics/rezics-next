import { historyWriterPorts } from './writer-ports.ts';
import type { HistoryBarrier } from '../contract/index.ts';
import type { CommandTransaction } from '../../command/command.ts';
import seal from './seal.sql';
import { type AccountReference, HistorySealedError, validateScope } from '../contract/index.ts';

// Use the same exact arbiter as the locator trigger. A concurrent first
// insert either supplies the row under SHARE or aborts this serializable attempt.
const openSealSql = `INSERT INTO core.history_seal AS guard (partition_no, account_route, account_id)
  VALUES ($1, $2, $3)
  ON CONFLICT (partition_no, account_route, account_id) DO SELECT FOR SHARE
  RETURNING guard.phase`;

/** Hold an existing seal or its new row through commit, in stable account order. */
export async function guardHistoryAccounts(
  tx: CommandTransaction,
  partition: number,
  accounts: readonly AccountReference[],
) {
  validateScope('command-receipt/v1', { artifactType: 'command-receipt/v1', accounts });
  for (const account of [...accounts].sort(
    (a, b) => a.accountRoute - b.accountRoute || a.accountId.localeCompare(b.accountId),
  )) {
    const {
      rows: [held],
    } = await tx.query({
      name: 'history_open_account_seal_v1',
      text: openSealSql,
      values: [partition, account.accountRoute, account.accountId],
    });
    if (held?.phase !== 'open') throw new HistorySealedError();
  }
}

/** The FK binds the irreversible local seal to permanent native erasure, never caller text. */
export async function sealHistoryAccount(
  tx: CommandTransaction,
  partition: number,
  accountRoute: number,
  accountId: string,
) {
  const rows = await seal.run(tx, { partition_no: partition, account_route: accountRoute, account_id: accountId });
  if (!rows) throw new TypeError('Missing committed erasure obligation');
}

/** The single pre-seal boundary for the ordinary scanner and independent
 * families. Never wait for the Access ACK, which also needs Main evidence.
 * The owner locks the original issuer handoff before any irreversible seal. */
export async function sealHistoryAfterHandoff(tx: CommandTransaction, partition: number, barrier: HistoryBarrier) {
  if (await holdHistorySeal(tx, partition, barrier.accountRoute, barrier.accountId)) return true;
  const owner = historyWriterPorts();
  if (owner) {
    if (!(await owner.lockAccessLifecycleHistoryHandoff(tx, barrier))) return false;
  } else {
    const required = await tx.query(
      `SELECT 1 WHERE EXISTS (SELECT FROM core.history_writer_policy WHERE singleton)
       OR EXISTS (SELECT FROM access.auth_erasure_obligation WHERE route=$1 AND account_id=$2)`,
      [barrier.accountRoute, barrier.accountId],
    );
    if (required.rowCount) return false;
  }
  await sealHistoryAccount(tx, partition, barrier.accountRoute, barrier.accountId);
  return true;
}

/** A durable child may reuse its selected sealed prefix. It has no authority
 * to close a new prefix while lifecycle producers are still writing. */
async function holdHistorySeal(tx: CommandTransaction, partition: number, accountRoute: number, accountId: string) {
  const result = await tx.query(
    `SELECT 1 FROM core.history_seal WHERE partition_no=$1 AND account_route=$2 AND account_id=$3
       AND phase<>'open' AND barrier_id=$3 FOR SHARE`,
    [partition, accountRoute, accountId],
  );
  return result.rowCount === 1;
}

export async function requireHistorySeal(
  tx: CommandTransaction,
  partition: number,
  accountRoute: number,
  accountId: string,
) {
  if (!(await holdHistorySeal(tx, partition, accountRoute, accountId)))
    throw new Error('Durable History requires the selected sealed prefix');
}
