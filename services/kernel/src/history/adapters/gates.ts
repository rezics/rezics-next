import type { CommandTransaction } from '../../command/command.ts';
import seal from './seal.sql';
import { type AccountReference, HistorySealedError, validateScope } from '../contract/index.ts';

/** Stable order, bounded materialization, then SHARE through commit, including an empty prefix. */
export async function guardHistoryAccounts(
  tx: CommandTransaction,
  partition: number,
  accounts: readonly AccountReference[],
) {
  validateScope('command-receipt/v1', { artifactType: 'command-receipt/v1', accounts });
  if (accounts.length === 0) return;
  const denied = await tx.query(
    `WITH requested AS MATERIALIZED (
       SELECT * FROM unnest($2::integer[],$3::uuid[]) AS a(account_route,account_id)
     ), guarded AS (
       INSERT INTO core.history_seal(partition_no,account_route,account_id)
       SELECT $1,account_route,account_id FROM requested ORDER BY account_route,account_id
       ON CONFLICT(partition_no,account_route,account_id) DO SELECT FOR SHARE
       RETURNING account_route,account_id,phase
     )
     SELECT 1 FROM requested LEFT JOIN guarded USING(account_route,account_id)
     WHERE guarded.phase IS DISTINCT FROM 'open' LIMIT 1`,
    [partition, accounts.map((account) => account.accountRoute), accounts.map((account) => account.accountId)],
  );
  if (denied.rows.length) throw new HistorySealedError();
}

/** The FK binds the irreversible local seal to permanent native erasure, never caller text. */
export async function sealHistoryAccount(
  tx: CommandTransaction,
  partition: number,
  accountRoute: number,
  accountId: string,
) {
  const rows = await seal.run(tx, { partition_no: partition, account_route: accountRoute, account_id: accountId });
  if (rows.length !== 1) throw new TypeError('Missing committed erasure obligation');
}
