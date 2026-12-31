import { expect, test } from 'bun:test';
import { createLifecycleCommands } from '../../src/access/lifecycle.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { encodeReceiptKey, receiptKeysFor } from '../../src/command/receipt-key.ts';
import { registerLibraryBulkReceiptConsumer } from '../../src/history/adapters/composition.ts';
import { sealHistoryAccount } from '../../src/history/adapters/gates.ts';
import { bulkTargetLocator } from '../../src/history/adapters/library-bulk-receipt-owner.ts';
import { libraryBulkReceiptReadiness } from '../../src/history/adapters/library-bulk-receipts.ts';
import { minimizeHistoryReceipt } from '../../src/history/adapters/receipt.ts';
import { recordHistoryReceivingProof } from '../../src/history/adapters/receiving.ts';
import { observeRetiredLibraryBulkReceipts } from '../../src/history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS as bits,
  HistoryRegistry,
  LIBRARY_BULK_TARGET_COMMAND_KIND,
  encodeLocator,
} from '../../src/history/contract/index.ts';
import { createCollectionBulkOperations } from '../../src/library/collection-bulk-operation.ts';
import { runCollectionBulkPage } from '../../src/library/collection-bulk-work.ts';
import { partitionOf } from '../../src/route/route.ts';
import { createProfileEntryFixture, entryKey } from '../library/support/profile-entry-fixture.ts';

test('a sealed status change survives removal of its manifest and each event waits for its exact receipt and deliveries', async () => {
  const f = await createProfileEntryFixture({ ownerScopes: ['account:delete'] });
  try {
    const actor = f.owner.actor;
    const accountId = actor.accountId;
    const subjectId = await f.createSubject('game');
    await f.commands.putEntry(actor, subjectId, { state: 'planned' }, entryKey());
    const deps = {
      pool: f.pool,
      access: f.access,
      tokens: f.tokens,
      clock: () => new Date(),
      readConsent: async () => ({ actorAccountId: accountId, clientId: actor.clientId, scopes: actor.scopes }),
    };
    const bulk = createCollectionBulkOperations(deps);
    const preview = await bulk.preview(
      actor,
      {
        action: 'set_status',
        state: 'completed',
        selection: { kind: 'explicit', targets: [{ subjectId }] },
      },
      entryKey(),
    );
    const { id: operationId, route } = preview.value.operation;
    await bulk.confirm(actor, operationId, entryKey());
    await runCollectionBulkPage(deps, { route, operationId });
    const partition = partitionOf(route);
    const key = encodeReceiptKey(
      receiptKeysFor(f.pool),
      LIBRARY_BULK_TARGET_COMMAND_KIND,
      { kind: 'account', id: accountId },
      `${operationId}:0`,
    );
    const locator = bulkTargetLocator(partition, accountId, key)!;
    const accounts = [
      { accountId, accountRoute: route, roles: bits.actor | bits.principal | bits['acting-human'] | bits.owner },
    ];
    const receipt = { partition, accounts, locator };
    const history = new HistoryRegistry();
    registerLibraryBulkReceiptConsumer({ history });
    // Live expiry already holds the source lock. A minimizer on a second
    // connection must still be able to lock this present receipt first.
    const destination = await f.pool.connect();
    try {
      await runCommand(f.pool, { maintenance: true, partition, deadline: Date.now() + 30_000 }, async (tx) => {
        const source = await tx.query(
          'SELECT 1 FROM library.bulk_operation WHERE route=$1 AND operation_id=$2 FOR UPDATE',
          [route, operationId],
        );
        expect(source.rowCount).toBe(1);
        const seen = await observeRetiredLibraryBulkReceipts(tx, {
          accountRoute: route,
          accountId,
          operationId,
          partition,
          ordinals: [0n],
        });
        expect(seen.size).toBe(0);
        const locked = await destination.query(
          `SELECT 1 FROM core.receipt WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2
           AND command_kind=$3 AND idempotency_key=$4 AND payload_state='present' FOR UPDATE NOWAIT`,
          [partition, accountId, LIBRARY_BULK_TARGET_COMMAND_KIND, key],
        );
        expect(locked.rowCount).toBe(1);
        return noEffect(null);
      });
    } finally {
      destination.release();
    }
    await createLifecycleCommands({ pool: f.pool, access: f.access }).tombstone(
      { actor, deadline: Date.now() + 30_000 },
      { accountId, key: entryKey() },
    );
    await runCommand(f.pool, { maintenance: true, partition, deadline: Date.now() + 30_000 }, async (tx) => {
      const erased = await tx.query<{ version: number; at: string }>(
        'SELECT version,at::text FROM access.erasure WHERE route=$1 AND account_id=$2',
        [route, accountId],
      );
      const barrier = { accountId, accountRoute: route, ...erased.rows[0]! };
      await sealHistoryAccount(tx, partition, route, accountId);
      const ready = () => libraryBulkReceiptReadiness(tx, receipt, barrier);
      expect(await ready()).toEqual({ ready: true });
      await tx.query('SAVEPOINT stale');
      await tx.query(
        `UPDATE library.bulk_target SET evidence=evidence-'localTarget' WHERE route=$1 AND operation_id=$2 AND ordinal=0`,
        [route, operationId],
      );
      expect(await ready()).toMatchObject({ ready: false });
      await tx.query('ROLLBACK TO SAVEPOINT stale');
      // Local retention and erasure may discard both source rows before the History page arrives.
      await tx.query('DELETE FROM library.bulk_target WHERE route=$1 AND operation_id=$2 AND ordinal=0', [
        route,
        operationId,
      ]);
      await tx.query('DELETE FROM library.bulk_operation WHERE route=$1 AND operation_id=$2', [route, operationId]);
      const native = (
        await tx.query<{ epoch: number; position: string }>(
          `SELECT epoch,position::text FROM core.receipt WHERE partition_no=$1 AND principal_id=$2
          AND principal_kind='account' AND command_kind=$3 AND idempotency_key=$4`,
          [partition, accountId, LIBRARY_BULK_TARGET_COMMAND_KIND, key],
        )
      ).rows[0]!;
      const event = (name: string, eventSeq: number) =>
        history.owner('outbox-event/v1', `com.rezics.library.${name}.v1`)!.readiness(
          tx,
          {
            accounts,
            partition,
            locator: {
              artifactType: 'outbox-event/v1',
              partitionNo: partition,
              position: BigInt(native.position),
              eventSeq,
            },
          },
          barrier,
        );
      const job = { partition_no: partition, account_route: route, account_id: accountId };
      expect(await minimizeHistoryReceipt(tx, job, Buffer.from(encodeLocator(locator)), history, barrier)).toBeNull();
      await tx.query('SAVEPOINT dispatch');
      await tx.query(
        `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position) VALUES ($1,'effects',$2,$3)
         ON CONFLICT(partition_no,consumer) DO UPDATE SET epoch=EXCLUDED.epoch,position=EXCLUDED.position`,
        [partition, native.epoch, native.position],
      );
      expect(await event('entry.updated', 0)).toMatchObject({ ready: false });
      expect(await recordHistoryReceivingProof(tx, barrier, partition, locator, f.pool)).toBeNull();
      expect(await event('entry.updated', 0)).toEqual({ ready: true });
      expect(await event('bulk.changed', 1)).toEqual({ ready: true });
      expect(await event('bulk.changed', 0)).toMatchObject({ ready: false });
      await tx.query(
        `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
         VALUES ($1,$2,0,'unexpected','unexpected')`,
        [partition, native.position],
      );
      expect(await event('entry.updated', 0)).toMatchObject({ ready: false });
      await tx.query('ROLLBACK TO SAVEPOINT dispatch');
      expect(await recordHistoryReceivingProof(tx, barrier, partition, locator, f.pool)).toBeNull();
      return { value: null, events: [{ type: 'com.rezics.history.minimized.v1', data: {} }] };
    });
  } finally {
    await f.close();
  }
}, 120_000);
