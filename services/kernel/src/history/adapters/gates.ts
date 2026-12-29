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
