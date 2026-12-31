import { currentCommand, hasLiveCommandTransaction, type CommandTransaction } from '../../command/command.ts';
import { nativeReceiptKeyCandidates } from '../../command/receipt-key.ts';
import { jsonParameter } from '../../database/json.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { partitionOf, routeOf } from '../../route/contract.ts';
import {
  encodeLocator,
  LIBRARY_BULK_TARGET_COMMAND_KIND,
  LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
  type LibraryBulkReceiptPage,
} from '../contract/index.ts';
import { bulkTargetLocator, bulkTargetWriter } from './library-bulk-receipt-owner.ts';
import { receivedRoleScope, type NativeScopeRow } from './receiving.ts';
import retired from './library-bulk-retired.sql';

type Observation = NativeScopeRow & {
  ordinal: number;
  transaction_id: string;
  idempotency_key: string;
  history_roles: number;
  barrier_version: number | null;
  barrier_at: string | null;
  role_digest: Buffer | null;
};

/** A curator or delegating principal may have erased before live result expiry.
 * Observe their immutable proof under the source command's locks. A positive
 * observation binds only a transaction. Library still checks the source ACK,
 * request digest and physical destination before discarding that result. */
export async function observeRetiredBulkTargets(tx: CommandTransaction, page: LibraryBulkReceiptPage) {
  const { accountId, accountRoute, operationId, partition, ordinals } = page;
  const result = new Map<bigint, string>();
  if (
    !hasLiveCommandTransaction(tx) ||
    routeOf(accountId) !== accountRoute ||
    routeOf(operationId) !== accountRoute ||
    currentCommand(tx).partition !== partitionOf(accountRoute) ||
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition >= 4096 ||
    !ordinals.length ||
    ordinals.length > 100 ||
    ordinals.some((n) => n < 0n || n >= 1000n) ||
    new Set(ordinals).size !== ordinals.length
  )
    return result;

  const keys = ordinals.flatMap((ordinal) =>
    nativeReceiptKeyCandidates(tx, LIBRARY_BULK_TARGET_COMMAND_KIND, accountId, `${operationId}:${ordinal}`).map(
      (storage_key) => {
        const locator = bulkTargetLocator(partition, accountId, storage_key);
        return {
          ordinal: Number(ordinal),
          storage_key,
          locator: locator ? Buffer.from(encodeLocator(locator)).toString('hex') : null,
        };
      },
    ),
  );
  const { rows } = await tx.query<Observation>(
    retired.sql,
    nativeQueryValues(retired, {
      route: accountRoute,
      account_id: accountId,
      partition_no: partition,
      command_kind: LIBRARY_BULK_TARGET_COMMAND_KIND,
      kind_id: LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
      keys: jsonParameter(keys),
    }),
  );
  if (rows.length > ordinals.length * 4) return result;
  for (const [ordinal, refs] of Map.groupBy(rows, (row) => row.ordinal)) {
    const first = refs[0]!;
    if (refs.length !== first.history_roles || refs.length > 3) continue;
    const locator = bulkTargetLocator(partition, accountId, first.idempotency_key);
    if (!locator) continue;
    const accounts = refs.map((ref) => ({
      accountRoute: ref.account_route,
      accountId: ref.account_id,
      roles: ref.roles,
    }));
    const artifact = { partition, accounts, locator };
    for (const ref of refs) {
      if (ref.account_id === accountId || !ref.role_digest || !ref.barrier_at || !ref.barrier_version) continue;
      const barrier = {
        accountRoute: ref.account_route,
        accountId: ref.account_id,
        version: ref.barrier_version,
        at: ref.barrier_at,
      };
      if (bulkTargetWriter(artifact, barrier)?.actor.accountId !== accountId) continue;
      const scope = receivedRoleScope(artifact, barrier, refs);
      if (scope && scope.digest.equals(ref.role_digest)) {
        result.set(BigInt(ordinal), first.transaction_id);
        break;
      }
    }
  }
  return result;
}
