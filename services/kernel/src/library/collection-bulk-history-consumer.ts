import type { Pool } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import {
  settleLibraryBulkReceiptDisposition,
  verifyLibraryBulkReceiptDisposition,
} from '../history/application/index.ts';
import type { LibraryBulkReceiptBinding, LibraryBulkReceiptDisposition } from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';
import candidates from './erasure-bulk-candidates.sql';
import type { LibraryBulkReceiptLocator } from '../history/contract/index.ts';

export type CollectionBulkHistoryDisposition = Readonly<{
  binding: LibraryBulkReceiptBinding;
  disposition: LibraryBulkReceiptDisposition;
}>;

const BEGIN = '00000000-0000-0000-0000-000000000000';

export function bulkErasurePosition(route: number, after: string | null) {
  if (after === null) return { after_operation: BEGIN, after_ordinal: -1n };
  const [operation, ordinal, extra] = after.split(':');
  if (
    !operation ||
    routeOf(operation) !== route ||
    !ordinal ||
    !/^(0|[1-9][0-9]{0,18})$/.test(ordinal) ||
    BigInt(ordinal) > 9223372036854775807n ||
    extra !== undefined
  )
    throw new TypeError('Invalid Library bulk erasure cursor');
  return { after_operation: operation, after_ordinal: BigInt(ordinal) };
}

/** Prepare exact target-home closures before opening the source-home cleanup command. */
export async function prepareCollectionBulkHistoryDispositions(
  pool: Pool,
  route: number,
  accountId: string,
  after: string | null,
): Promise<readonly CollectionBulkHistoryDisposition[]> {
  const rows = await withConnection(pool, (client) =>
    candidates.run(client, { route, account_id: accountId, ...bulkErasurePosition(route, after) }),
  );
  const settled: CollectionBulkHistoryDisposition[] = [];
  for (const row of rows) {
    const destination = row.collectionId ? routeOf(row.collectionId) : null;
    const receipt = row.receipt as LibraryBulkReceiptLocator;
    if (destination === null || destination === route || receipt.principalId !== accountId) continue;
    const binding: LibraryBulkReceiptBinding = {
      accountRoute: route,
      accountId,
      operationId: row.operationId,
      sourceDigest: row.sourceDigest,
      ordinal: row.ordinal,
      receipt,
    };
    const disposition = await settleLibraryBulkReceiptDisposition(pool, binding);
    if (disposition) settled.push({ binding, disposition });
  }
  return settled;
}

/** Capabilities are checked against the locked source rows before SQL receives only their keys. */
export async function verifyCollectionBulkHistoryDispositions(
  tx: CommandTransaction,
  route: number,
  accountId: string,
  prepared: readonly CollectionBulkHistoryDisposition[],
): Promise<readonly Readonly<{ operation_id: string; ordinal: string }>[]> {
  const verified: { operation_id: string; ordinal: string }[] = [];
  for (const item of prepared.slice(0, 100)) {
    if (
      item.binding.accountRoute === route &&
      item.binding.accountId === accountId &&
      (await verifyLibraryBulkReceiptDisposition(tx, item.binding, item.disposition))
    )
      verified.push({ operation_id: item.binding.operationId, ordinal: item.binding.ordinal });
  }
  return verified;
}
