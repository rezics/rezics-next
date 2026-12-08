import type { CommandTransaction } from '../../command/command.ts';
import seal from './seal.sql';
import { type AccountReference, HistorySealedError, validateScope } from '../contract/index.ts';

const holdSealSql = `SELECT phase FROM core.history_seal
  WHERE partition_no=$1 AND account_route=$2 AND account_id=$3 FOR SHARE`;

const openSealSql = `WITH held AS MATERIALIZED (${holdSealSql}), inserted AS (
  INSERT INTO core.history_seal(partition_no,account_route,account_id)
  SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT FROM held)
  ON CONFLICT DO NOTHING RETURNING phase
)
SELECT phase FROM held UNION ALL SELECT phase FROM inserted`;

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
    const args = [partition, account.accountRoute, account.accountId];
    const {
      rows: [opened],
    } = await tx.query(openSealSql, args);
    // A concurrent insert can win the unique key without being visible to the
    // opening statement. Take SHARE on its row using the next statement's snapshot.
    const held = opened ?? (await tx.query(holdSealSql, args)).rows[0];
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
  if (rows.length !== 1) throw new TypeError('Missing committed erasure obligation');
}
