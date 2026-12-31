import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { CommandTransaction } from '../../src/command/command.ts';
import { BULK_CHANGED_EVENT } from '../../src/library/collection-bulk-operation.ts';
import { expireCollectionBulkPage } from '../../src/library/collection-bulk-retention.ts';
import { registerLibraryBulkReceiptConsumer } from '../../src/history/adapters/composition.ts';
import { HistoryRegistry } from '../../src/history/contract/index.ts';
import {
  confirmCollectionBulk,
  previewCollectionBulk,
  type CollectionBulkKey,
} from '../../src/library/collection-bulk-store.ts';
import { purgeOwnedGraphPage } from '../../src/library/erasure-owned-graph.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';

let db: GrowthDatabase;
beforeAll(async () => {
  registerLibraryBulkReceiptConsumer({ history: new HistoryRegistry() });
  db = await openGrowthDatabase();
});
afterAll(async () => {
  await db?.close();
});

async function capture(
  tx: CommandTransaction,
  input: CollectionBulkKey & { now: string },
  collectionId: string | null,
  count: number,
) {
  const { route, operationId, accountId } = input;
  const transactionId = newId(route);
  const commandKind = 'library.collectionBulk.preview';
  const digest = 'a'.repeat(64);
  await previewCollectionBulk(tx, {
    ...input,
    transactionId,
    request: collectionId
      ? {
          action: 'add_to_collection',
          collectionId,
          destinationVisibility: 'private',
          selection: { kind: 'explicit' },
        }
      : { action: 'set_status', state: 'completed', selection: { kind: 'explicit' } },
    targets: Array.from({ length: count }, () => ({
      kind: 'subject' as const,
      subjectId: newId(route),
      requestedSubjectId: null,
      expected: { kind: 'absent' as const, slotGeneration: '0' },
      ...(collectionId ? { collectionId } : {}),
    })),
    initiator: {
      operation: { route, id: operationId, sourceId: operationId, kind: 'library.collectionBulk.operation' },
      actor: { kind: 'account', accountId, clientId: 'test', scopes: [], requestedBy: null, authnEpoch: 1 },
      initiatorAccountId: accountId,
      recordedTransactionId: transactionId,
      sourceDigest: digest,
      originalDelegation: null,
      originalAccount: { minimumAuthnEpoch: '1', operatorAccountId: null },
      creation: {
        commandKind,
        idempotencyKey: operationId,
        requestDigest: digest,
        target: { route, id: accountId },
      },
    },
    creationReceipt: {
      partition: partitionOf(route),
      principalKind: 'account',
      principalId: accountId,
      commandKind,
      key: operationId,
      digest,
    },
  });
}

async function cancelUnused(tx: CommandTransaction, { route, operationId }: CollectionBulkKey) {
  await tx.query(
    `UPDATE library.bulk_operation SET phase='completed'
     WHERE route=$1 AND operation_id=$2 AND phase='preview' AND confirmed_at IS NULL`,
    [route, operationId],
  );
  await tx.query(
    `UPDATE library.bulk_target SET state='cancelled',reason='cancel_requested' WHERE route=$1 AND operation_id=$2`,
    [route, operationId],
  );
}

test('a moved remote window and fenced previews let terminal cleanup advance to a local operation', async () => {
  const route = 0x1300;
  const accountId = newId(route);
  const [moved, local, fenced, cancelled] = Array.from({ length: 4 }, () => newId(route)).sort() as [
    string,
    string,
    string,
    string,
  ];
  const movedRoute = 0x2500;
  const fencedRoute = 0x2510;
  const tx = await db.admin.connect();
  try {
    await tx.query('BEGIN');
    for (const [operationId, collectionId, count] of [
      [moved, newId(movedRoute), 101],
      [local, null, 1],
      [fenced, newId(fencedRoute), 1],
      [cancelled, newId(fencedRoute), 1],
    ] as const) {
      const input = { route, accountId, operationId, now: new Date().toISOString() };
      await capture(tx, input, collectionId, count);
      if (operationId === cancelled) await cancelUnused(tx, input);
      else if (operationId !== fenced) await confirmCollectionBulk(tx, input);
    }
    await tx.query(
      `INSERT INTO access.account(route,account_id,kind,state,authn_fenced,transaction_id)
       VALUES($1,$2,'actor','deleted',true,$2)`,
      [route, accountId],
    );
    await tx.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now())', [route, accountId]);
    await tx.query('COMMIT');
  } catch (error) {
    await tx.query('ROLLBACK');
    throw error;
  } finally {
    tx.release();
  }

  let segment = 0;
  const page = (kind: 'bulk_target' | 'bulk_operation', after: string | null = null) =>
    purgeOwnedGraphPage(db.pool, { accountId, kind, after, parent: null, ordinal: 0, segment: segment++ });
  const remaining = async () =>
    (
      await db.admin.query(
        `SELECT o.operation_id, count(t.ordinal)::int AS targets FROM library.bulk_operation o
       LEFT JOIN library.bulk_target t USING (route,account_id,operation_id)
     WHERE o.route=$1 AND o.account_id=$2 GROUP BY o.operation_id ORDER BY o.operation_id`,
        [route, accountId],
      )
    ).rows;

  const cursor = `${moved}:99`;
  try {
    await db.admin.query("UPDATE core.partition SET write_state='moved',moved_to='other' WHERE partition_no=$1", [
      partitionOf(movedRoute),
    ]);
    await db.admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [
      partitionOf(fencedRoute),
    ]);
    expect(await page('bulk_target')).toMatchObject({ removed: 0, blocked: true, bulkAfter: cursor });
    expect(await page('bulk_target', cursor)).toMatchObject({ removed: 1, blocked: true });
    expect(await page('bulk_operation')).toMatchObject({ removed: 1, blocked: true });
    expect(await remaining()).toEqual([
      { operation_id: moved, targets: 101 },
      { operation_id: fenced, targets: 1 },
      { operation_id: cancelled, targets: 1 },
    ]);
  } finally {
    await db.admin.query(
      "UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=ANY($1::integer[])",
      [[partitionOf(movedRoute), partitionOf(fencedRoute)]],
    );
  }

  // Both never-confirmed previews can now prove absence. Confirmed remote targets still need their receipts.
  expect(await page('bulk_target', cursor)).toMatchObject({ removed: 2, blocked: true });
  expect(await page('bulk_operation')).toMatchObject({ removed: 2, blocked: true });
  expect(await remaining()).toEqual([{ operation_id: moved, targets: 101 }]);
});

test('live expiry skips a held window, seeks tied operations and retries a fenced preview only after recovery', async () => {
  const route = 0x1304;
  const accountId = newId(route);
  const [held, confirmed, fenced, cancelled, local] = Array.from({ length: 5 }, () => newId(route)).sort() as [
    string,
    string,
    string,
    string,
    string,
  ];
  const now = new Date().toISOString();
  const expiry = { pool: db.pool, clock: () => new Date(Date.parse(now) + 48 * 3_600_000) };
  const sibling = newId(route + 1); // Distinct source and destination routes in the same partition.
  const other = 0x2610;
  const key = (operationId: string) => ({ route, accountId, operationId, now });
  await db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','active',$2)`,
    [route, accountId],
  );
  await capture(db.admin, key(held), sibling, 101);
  await db.admin.query(
    `UPDATE library.bulk_target SET receipt=receipt-'digest'
     WHERE route=$1 AND operation_id=$2 AND ordinal<100`,
    [route, held],
  );
  await capture(db.admin, key(confirmed), sibling, 1);
  await confirmCollectionBulk(db.admin, key(confirmed));
  await capture(db.admin, key(fenced), newId(other), 1);
  await capture(db.admin, key(cancelled), sibling, 1);
  await cancelUnused(db.admin, key(cancelled));
  await capture(db.admin, key(local), null, 1);
  const remaining = async () =>
    (
      await db.admin.query(
        `SELECT operation_id,awaiting_history,count(t.ordinal)::integer AS targets
         FROM library.bulk_operation o LEFT JOIN library.bulk_target t USING(route,operation_id,account_id)
         WHERE o.route=$1 AND o.account_id=$2 GROUP BY operation_id,awaiting_history ORDER BY operation_id`,
        [route, accountId],
      )
    ).rows;
  try {
    await db.admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [partitionOf(other)]);
    let cursor = await expireCollectionBulkPage(expiry, route);
    expect(cursor).toMatchObject({ operationId: held, page: { ordinal: 99n } });
    for (const operationId of [held, confirmed, fenced, cancelled, local]) {
      cursor = await expireCollectionBulkPage(expiry, route, cursor!);
      expect(cursor?.operationId).toBe(operationId);
    }
    expect(await expireCollectionBulkPage(expiry, route, cursor!)).toBeNull();
    // The confirmed operation only changes custody. A blocked page or a
    // temporary destination fence changes nothing and must emit no event.
    const changes = await db.admin.query(
      `SELECT data->>'operationId' AS operation_id FROM core.outbox
       WHERE partition_no=$1 AND type=$2 AND subject=$3 ORDER BY position,event_seq`,
      [partitionOf(route), BULK_CHANGED_EVENT, accountId],
    );
    expect(changes.rows.map((row) => row.operation_id)).toEqual([held, confirmed, cancelled, local]);
    expect(await remaining()).toEqual([
      { operation_id: held, awaiting_history: true, targets: 100 },
      { operation_id: confirmed, awaiting_history: true, targets: 1 },
      { operation_id: fenced, awaiting_history: false, targets: 1 },
    ]);
  } finally {
    await db.admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [partitionOf(other)]);
  }
  expect((await expireCollectionBulkPage(expiry, route))?.operationId).toBe(fenced);
  expect(await expireCollectionBulkPage(expiry, route)).toBeNull();
  expect(await remaining()).toEqual([
    { operation_id: held, awaiting_history: true, targets: 100 },
    { operation_id: confirmed, awaiting_history: true, targets: 1 },
  ]);
});
