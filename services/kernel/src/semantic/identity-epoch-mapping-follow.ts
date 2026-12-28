import type { Pool, PoolClient } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { instrumentNativeCollectionWork, type NativeCollectionWork } from '../library/collection-native-work.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityJobPartition } from './identity-adapters/identity-epoch-contract.ts';
import type {
  IdentityChange,
  IdentityJobRef,
  IdentityNativeReceipt,
} from './identity-adapters/identity-epoch-contract.ts';
import { pendingLibraryMappingSQL } from './identity-pending-library-mapping-statements.ts';
import original from './identity-epoch-mapping-follow-original.sql';
import { currentReadSnapshot, withReadTransaction } from './read.ts';

type OriginalRow = {
  complete_unit: number;
  complete_transaction: string;
  complete_epoch: number;
  complete_position: string;
  unit: number | null;
  original: string | null;
  previous_terminal: string | null;
  terminal: string | null;
  native_partition: number | null;
  native_epoch: number | null;
  native_position: string | null;
  native_transaction_id: string | null;
};

export type IdentityMappingFollowPage = Readonly<{
  finalUnit: number;
  completion: IdentityNativeReceipt;
}> &
  (
    | Readonly<{ state: 'original'; unit: number; change: IdentityChange; mapping: IdentityNativeReceipt }>
    | Readonly<{ state: 'exhausted' }>
  );

/** Scope-independent released Mapping stream. A consumer can only count EOF after consuming its
 * own saved unit cursor. A legacy gap cannot become an exhausted stream.
 */
export async function readIdentityMappingFollowPage(
  pool: Pool,
  job: IdentityJobRef,
  afterUnit: number,
  work: NativeCollectionWork,
  deadline: number,
): Promise<IdentityMappingFollowPage | null> {
  if (!Number.isSafeInteger(afterUnit) || afterUnit < 0 || afterUnit > 2147483647 || currentReadSnapshot(pool))
    return null;
  const row = await instrumentNativeCollectionWork(
    pool,
    work,
    (sql, values) =>
      sql === original.sql
        ? {
            nativeRows: 16,
            nativePoints: 16,
            candidateKeys: 1,
            witnessKeys: 0,
            identityMetadataRows: 0,
            statements: 1,
            emptySeeks: 1,
            bytes: statementBytes(original) + Buffer.byteLength(JSON.stringify(values)) + 1024,
          }
        : undefined,
    () => withReadTransaction(pool, (tx) => readIdentityMappingFollowPageAt(tx, job, afterUnit), deadline),
  );
  return row;
}

/** The ordinary Library consumer can read the same control-home evidence within its
 * native receiving command. The SQL resolves no original's foreign writer home.
 */
export async function readIdentityMappingFollowPageAt(
  tx: Pick<PoolClient, 'query'>,
  job: IdentityJobRef,
  afterUnit: number,
): Promise<IdentityMappingFollowPage | null> {
  if (!Number.isSafeInteger(afterUnit) || afterUnit < 0 || afterUnit > 2147483647) return null;
  const home = identityJobPartition(job);
  const { rows } = await tx.query<OriginalRow>(original.sql, [home, job.jobId, job.epoch.toString(), afterUnit]);
  if (rows.length !== 1) return null;
  const row = rows[0]!;
  const completed = {
    finalUnit: row.complete_unit,
    completion: {
      partition: home,
      epoch: row.complete_epoch,
      position: BigInt(row.complete_position),
      transactionId: row.complete_transaction,
    },
  };
  if (row.unit === null) return { ...completed, state: 'exhausted' };
  if (
    row.unit <= afterUnit ||
    row.unit > row.complete_unit ||
    !row.original ||
    !row.previous_terminal ||
    !row.terminal ||
    row.native_partition === null ||
    !row.native_epoch ||
    !row.native_position ||
    !row.native_transaction_id
  )
    return null;
  const route = routeOf(row.original);
  if (
    route === null ||
    row.native_partition !== partitionOf(route) ||
    routeOf(row.previous_terminal) === null ||
    routeOf(row.terminal) === null
  )
    return null;
  return {
    ...completed,
    state: 'original',
    unit: row.unit,
    change: { original: row.original, previousTerminal: row.previous_terminal, terminal: row.terminal },
    mapping: {
      partition: row.native_partition,
      epoch: row.native_epoch,
      position: BigInt(row.native_position),
      transactionId: row.native_transaction_id,
    },
  };
}

/** Lock the original and its fence in the receiving command. The local cursor and
 * foreign handoff each compare the returned evidence with their own saved receipt.
 */
export async function lockIdentityMappingForFollow(
  tx: CommandTransaction,
  job: IdentityJobRef,
  input: Readonly<{ route: number; original: string; scopeDigest: string }>,
) {
  const { rows } = await tx.query<{
    terminal: string;
    ownerEpoch: number;
    position: string;
    transactionId: string;
    unit: number;
  }>(pendingLibraryMappingSQL.affected + '\nFOR SHARE OF m,f', [
    input.route,
    input.original,
    job.jobId,
    job.epoch.toString(),
    input.scopeDigest,
  ]);
  return rows.length === 1 ? rows[0] : undefined;
}
