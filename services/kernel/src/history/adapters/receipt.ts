import { PROGRESS_ORIGINAL_UNAVAILABLE, PROGRESS_RECORD, selectedProgressRecord } from './library-progress-record.ts';
import { lockRecordHistoryCopy, type RecordHistoryLocalJob } from './record-source-lock.ts';
import type { CommandTransaction } from '../../command/command.ts';
import minimize from './receipt.sql';
import { agentIdentityCopyRetentionGap } from './agent-identity-source.ts';
import { commandHistoryKind } from '../application/records.ts';
import { LIBRARY_BULK_TARGET_HISTORY_OWNER } from './library-bulk-receipt-owner.ts';
import {
  type HistoryBarrier,
  type HistoryReceivingContext,
  HistoryRegistry,
  decodeLocator,
  LIBRARY_BULK_TARGET_COMMAND_KIND,
  LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
} from '../contract/index.ts';

/** Actual owner disposition: this response has no downstream workflow consumers. No other
 * receipt kind acquires readiness from age, DBOS state or this registration. */
export const RECEIPT_OWNER_DISPOSITIONS = Object.freeze({
  'access.account.preferences': Object.freeze({ commandKindId: 1, minimizerVersion: 1, barrierCompletesResult: true }),
  'library.entry.retention.purge': Object.freeze({
    commandKindId: 2,
    minimizerVersion: 1,
    barrierCompletesResult: true,
  }),
  // Recovery receipts have no response workflow. Their independent two-slot native cut
  // and current account-updated receiver remain required before physical minimization.
  'access.agent-identity.recover': Object.freeze({
    commandKindId: 7,
    minimizerVersion: 1,
    barrierCompletesResult: true,
  }),
  // Watch results have no durable response consumers. This ordinary-record disposition is
  // independent of their account-erasure owner registration; record source locks still apply.
  'content.board.watch': Object.freeze({ commandKindId: 8, minimizerVersion: 1, barrierCompletesResult: true }),
  'content.watch.remove': Object.freeze({ commandKindId: 9, minimizerVersion: 1, barrierCompletesResult: true }),
  'content.thread.reading_position.set': Object.freeze({
    commandKindId: 10,
    minimizerVersion: 1,
    barrierCompletesResult: true,
  }),
  'content.thread.read_frontier.set': Object.freeze({
    commandKindId: 11,
    minimizerVersion: 1,
    barrierCompletesResult: true,
  }),
  'content.discussion_list.set': Object.freeze({
    commandKindId: 12,
    minimizerVersion: 1,
    barrierCompletesResult: true,
  }),
  'content.discussion_view.change': Object.freeze({
    commandKindId: 14,
    minimizerVersion: 1,
    barrierCompletesResult: true,
  }),
  'content.favorite.change': Object.freeze({
    commandKindId: 2002,
    minimizerVersion: 1,
    barrierCompletesResult: true,
  }),
});
type Job = {
  partition_no: number;
  account_route: number;
  account_id: string;
};

export async function minimizeHistoryReceipt(
  tx: CommandTransaction,
  job: Job | RecordHistoryLocalJob,
  locator: Buffer,
  registry?: HistoryRegistry,
  barrier?: HistoryBarrier,
  context?: HistoryReceivingContext,
): Promise<string | null> {
  const record = 'authority' in job;
  if (record && !(await lockRecordHistoryCopy(tx, job, 'command-receipt/v1', locator))) return 'record-source-stale';
  const key = decodeLocator('command-receipt/v1', locator);
  if (key.artifactType !== 'command-receipt/v1' || key.partitionNo !== job.partition_no)
    throw new TypeError('Receipt owner disposition unavailable');
  const kind =
    key.commandKindId === LIBRARY_BULK_TARGET_COMMAND_KIND_ID
      ? LIBRARY_BULK_TARGET_COMMAND_KIND
      : commandHistoryKind(key.commandKindId);
  if (!kind) return 'receipt-owner-unregistered';
  if (!record && kind === PROGRESS_RECORD && (!barrier || !selectedProgressRecord(tx, barrier, locator)))
    return PROGRESS_ORIGINAL_UNAVAILABLE;
  const identityGap = await agentIdentityCopyRetentionGap(
    tx,
    job.partition_no,
    'command-receipt/v1',
    locator,
    registry?.requiredFamilies.length === 1,
  );
  if (identityGap) return identityGap;
  const storageKey = `rk1.${key.keyVersion}.${Buffer.from(key.keyToken, 'hex').toString('base64url')}`;
  // Artifact-leading inverse bounds every association without enumerating account prefixes.
  const associations = await tx.query(
    `SELECT account_route,account_id,roles,minimizer_version FROM core.history_locator
    WHERE partition_no=$1 AND artifact_type='command-receipt/v1' AND locator=$2
    ORDER BY account_route,account_id LIMIT 65 FOR UPDATE`,
    [job.partition_no, locator],
  );
  if (
    associations.rows.length > 64 ||
    associations.rows.some((row) => row.minimizer_version !== 1) ||
    (!record &&
      !associations.rows.some((row) => row.account_route === job.account_route && row.account_id === job.account_id))
  )
    throw new TypeError('Receipt source scope proof unavailable');
  if (record) {
    // These native dispositions explicitly have no response consumers, including living work.
    // An account-erasure readiness callback is never reused as ordinary-record permission.
    if (!Object.hasOwn(RECEIPT_OWNER_DISPOSITIONS, kind)) return 'receipt-record-consumer-proof-unavailable';
  } else if (registry) {
    const owner = registry.owner(
      'command-receipt/v1',
      kind === LIBRARY_BULK_TARGET_COMMAND_KIND ? LIBRARY_BULK_TARGET_HISTORY_OWNER : kind,
    );
    if (!owner || !barrier) return 'receipt-consumer-proof-unavailable';
    const readiness = await owner.readiness(
      tx,
      {
        partition: job.partition_no,
        locator: key,
        accounts: associations.rows.map((row) => ({
          accountRoute: row.account_route,
          accountId: row.account_id,
          roles: row.roles,
        })),
      },
      barrier,
      context,
    );
    if (!readiness.ready) return readiness.gap;
  } else return 'receipt-consumer-proof-unavailable';
  const params = [key.partitionNo, key.principalKind, key.principalId, storageKey, kind];
  const source = await tx.query(
    `SELECT payload_state FROM core.receipt
    WHERE partition_no=$1 AND principal_kind=$2 AND principal_id=$3
      AND command_kind=$5 AND idempotency_key=$4 FOR UPDATE`,
    params,
  );
  if (source.rows.length !== 1) throw new TypeError('Receipt source proof unavailable');
  if (kind === PROGRESS_RECORD && source.rows[0].payload_state !== 'present') return PROGRESS_ORIGINAL_UNAVAILABLE;
  if (source.rows[0].payload_state === 'present') {
    const changed = await minimize.run(tx, {
      partition_no: key.partitionNo,
      principal_kind: key.principalKind,
      principal_id: key.principalId,
      storage_key: storageKey,
      command_kind: kind,
    });
    if (!changed) throw new TypeError('Receipt minimization lost its source');
  } else if (source.rows[0].payload_state !== 'minimized') throw new TypeError('Unknown receipt payload state');
  // A live account's association remains pending until its own committed barrier exists. This
  // account's proof and the physical response mutation always commit or roll back together.
  if (!record)
    await tx.query(
      `UPDATE core.history_locator SET state='minimized',proof_barrier=$3
    WHERE partition_no=$1 AND account_route=$2 AND account_id=$3
      AND artifact_type='command-receipt/v1' AND locator=$4`,
      [job.partition_no, job.account_route, job.account_id, locator],
    );
  return null;
}
