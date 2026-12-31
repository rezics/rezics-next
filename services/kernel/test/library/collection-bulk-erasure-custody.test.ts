import { afterAll, beforeAll, expect, test } from 'bun:test';
import { registerLibraryBulkReceiptConsumer } from '../../src/history/adapters/composition.ts';
import { HistoryRegistry } from '../../src/history/contract/index.ts';
import { confirmCollectionBulk, previewCollectionBulk } from '../../src/library/collection-bulk-store.ts';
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

test('a moved remote window and a fenced preview let local cleanup advance without releasing either manifest', async () => {
  const route = 0x1300;
  const accountId = newId(route);
  const [moved, local, fenced] = [newId(route), newId(route), newId(route)].sort() as [string, string, string];
  const movedRoute = 0x2500;
  const fencedRoute = 0x2510;
  const tx = await db.admin.connect();
  try {
    await tx.query('BEGIN');
    for (const [operationId, collectionId, count] of [
      [moved, newId(movedRoute), 101],
      [local, null, 1],
      [fenced, newId(fencedRoute), 1],
    ] as const) {
      const input = { route, accountId, operationId, now: new Date().toISOString() };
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
      if (operationId !== fenced) await confirmCollectionBulk(tx, input);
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
    ]);
  } finally {
    await db.admin.query(
      "UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=ANY($1::integer[])",
      [[partitionOf(movedRoute), partitionOf(fencedRoute)]],
    );
  }

  // The unused preview can now prove absence. Confirmed remote targets still need their receipts.
  expect(await page('bulk_target', cursor)).toMatchObject({ removed: 1, blocked: true });
  expect(await page('bulk_operation')).toMatchObject({ removed: 1, blocked: true });
  expect(await remaining()).toEqual([{ operation_id: moved, targets: 101 }]);
});
