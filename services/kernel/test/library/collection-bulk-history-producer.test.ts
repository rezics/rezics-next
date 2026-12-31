import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { DurableInitiatorRecord } from '../../src/access/durable-initiator.ts';
import { createLifecycleCommands } from '../../src/access/lifecycle.ts';
import { noEffect, runCommand, type CommandTransaction } from '../../src/command/command.ts';
import { sealHistoryAccount } from '../../src/history/adapters/gates.ts';
import { libraryBulkReceiptReadiness } from '../../src/history/adapters/library-bulk-receipts.ts';
import { registerLibraryBulkReceiptConsumer } from '../../src/history/adapters/composition.ts';
import { minimizeHistoryReceipt } from '../../src/history/adapters/receipt.ts';
import { recordHistoryReceivingProof } from '../../src/history/adapters/receiving.ts';
import { HistoryRegistry, type HistoryArtifact, type HistoryBarrier } from '../../src/history/contract/index.ts';
import { HistorySealedError } from '../../src/history/contract/errors.ts';
import { ACCOUNT_ROLE_BITS as R } from '../../src/history/contract/contracts.ts';
import { decodeLocator, encodeLocator } from '../../src/history/contract/locator.ts';
import { commandHistoryKind } from '../../src/history/application/records.ts';
import {
  confirmCollectionBulk,
  pageCollectionBulkManifest,
  previewCollectionBulk,
  type CollectionBulkIntent,
  type CollectionBulkTarget,
} from '../../src/library/collection-bulk-store.ts';
import { expireCollectionBulkPage } from '../../src/library/collection-bulk-retention.ts';
import { acknowledgeCollectionBulkOutcome } from '../../src/library/collection-bulk-work.ts';
import { executeCollectionAddTarget } from '../../src/library/collection-bulk-add.ts';
import { executeCollectionRemoveTarget } from '../../src/library/collection-bulk-remove.ts';
import type { BulkDependencies, TargetCommand } from '../../src/library/bulk-contract.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  createCollectionBatchFixture,
  batchScopes,
  entryKey,
  type CollectionBatchFixture,
} from './support/collection-batch-fixture.ts';
import { testTokens } from '../support/test-kernel.ts';

let f: CollectionBatchFixture;
const history = new HistoryRegistry();

beforeAll(async () => {
  registerLibraryBulkReceiptConsumer({ history });
  f = await createCollectionBatchFixture();
}, 120_000);

afterAll(async () => {
  await f?.close();
});

async function capture(
  actor: AccountActor,
  request: CollectionBulkIntent,
  targets: readonly CollectionBulkTarget[],
): Promise<{ command: TargetCommand; dependencies: BulkDependencies }> {
  const route = routeOf(actor.accountId)!;
  const operationId = newId(route);
  const source = { route, id: operationId, sourceId: operationId, kind: 'library.collectionBulk.operation' };
  const initiator: DurableInitiatorRecord = {
    operation: source,
    initiatorAccountId: actor.accountId,
    actor,
    recordedTransactionId: newId(route),
    sourceDigest: 'a'.repeat(64),
    originalDelegation: null,
    originalAccount: { minimumAuthnEpoch: String(actor.authnEpoch), operatorAccountId: null },
    creation: {
      commandKind: 'library.collectionBulk.preview',
      idempotencyKey: entryKey(),
      requestDigest: createHash('sha256').update(operationId).digest('hex'),
      target: { route, id: actor.accountId },
    },
  };
  const tx = await f.pool.connect();
  let sourceDigest = '';
  let command!: TargetCommand;
  try {
    await tx.query('BEGIN');
    const input = { route, accountId: actor.accountId, operationId };
    const operation = await previewCollectionBulk(tx, {
      ...input,
      request,
      targets,
      initiator,
      transactionId: initiator.recordedTransactionId,
      now: new Date().toISOString(),
      creationReceipt: {
        partition: partitionOf(route),
        principalKind: 'account',
        principalId: actor.accountId,
        commandKind: initiator.creation.commandKind,
        key: initiator.creation.idempotencyKey,
        digest: initiator.creation.requestDigest,
      },
    });
    sourceDigest = operation.sourceDigest;
    await confirmCollectionBulk(tx, { ...input, now: new Date().toISOString() });
    const [row] = await pageCollectionBulkManifest(tx, { ...input, limit: 1 });
    if (!row) throw new Error('Bulk target was not persisted');
    command = {
      source,
      sourceDigest,
      target: { ...row.target, operationId, ordinal: row.ordinal },
      receipt: row.receipt,
      identity: { clientId: actor.clientId, requestedBy: actor.requestedBy },
      chunkIndex: 0,
      deadline: Date.now() + 30_000,
    };
    await tx.query('COMMIT');
  } catch (error) {
    await tx.query('ROLLBACK');
    throw error;
  } finally {
    tx.release();
  }
  const dependencies: BulkDependencies = {
    pool: f.pool,
    access: f.access,
    tokens: testTokens(),
    clock: () => new Date(),
    readInitiator: async () => initiator,
    initiators: {
      async restoreInitiator(input) {
        expect(input.operation).toEqual(source);
        return actor;
      },
    },
  };
  return { command, dependencies };
}

async function expectTargetHistory(
  actor: AccountActor,
  curatorId: string,
  transactionId: string,
  emitsEvent: boolean,
): Promise<HistoryArtifact> {
  const partition = partitionOf(routeOf(curatorId)!);
  const receipt = (
    await f.pool.query<{ idempotency_key: string }>(
      `SELECT idempotency_key FROM core.receipt
       WHERE partition_no=$1 AND transaction_id=$2 AND command_kind=$3`,
      [partition, transactionId, 'library.collectionBulk.target'],
    )
  ).rows[0];
  expect(receipt).toBeTruthy();
  const [namespace, version, token] = receipt!.idempotency_key.split('.');
  expect(namespace).toBe('rk1');
  const receiptToken = Buffer.from(token!, 'base64url').toString('hex');
  const outbox = await f.pool.query<{ position: string; event_seq: number }>(
    `SELECT o.position::text AS position,o.event_seq FROM editorial.write_basis b
     JOIN core.outbox o USING(partition_no,epoch,position)
     WHERE b.partition_no=$1 AND b.transaction_id=$2 ORDER BY o.event_seq`,
    [partition, transactionId],
  );
  const candidates = await f.pool.query<{
    account_id: string;
    roles: number;
    artifact_type: 'command-receipt/v1' | 'outbox-event/v1';
    locator: Buffer;
  }>(
    `SELECT account_id,roles,artifact_type,locator FROM core.history_locator
     WHERE partition_no=$1 AND account_route=ANY($2::integer[]) AND account_id=ANY($3::uuid[])`,
    [partition, [routeOf(actor.accountId), routeOf(curatorId)], [actor.accountId, curatorId]],
  );
  const receiptRows = candidates.rows.filter(({ artifact_type, locator }) => {
    if (artifact_type !== 'command-receipt/v1') return false;
    const decoded = decodeLocator('command-receipt/v1', locator);
    return (
      decoded.artifactType === artifact_type &&
      decoded.principalId === actor.accountId &&
      decoded.commandKindId === 4000 &&
      decoded.keyVersion === Number(version) &&
      decoded.keyToken === receiptToken
    );
  });
  const receiptRoles = receiptRows
    .map(({ account_id, roles }) => ({ account_id, roles }))
    .sort((a, b) => a.account_id.localeCompare(b.account_id));
  expect(receiptRoles).toEqual(
    [
      { account_id: actor.accountId, roles: R.actor | R.principal | R['acting-human'] },
      { account_id: curatorId, roles: R.owner },
    ].sort((a, b) => a.account_id.localeCompare(b.account_id)),
  );

  const eventRows = candidates.rows
    .filter(({ artifact_type, locator }) => {
      if (artifact_type !== 'outbox-event/v1') return false;
      const decoded = decodeLocator('outbox-event/v1', locator);
      return (
        decoded.artifactType === artifact_type &&
        outbox.rows.some((event) => decoded.position === BigInt(event.position) && decoded.eventSeq === event.event_seq)
      );
    })
    .map(({ account_id, roles }) => ({ account_id, roles }))
    .sort((a, b) => a.account_id.localeCompare(b.account_id));
  expect(eventRows).toEqual(
    emitsEvent
      ? [
          { account_id: actor.accountId, roles: R.actor | R.principal | R['acting-human'] },
          { account_id: curatorId, roles: R.owner },
        ].sort((a, b) => a.account_id.localeCompare(b.account_id))
      : [],
  );
  return {
    partition,
    locator: decodeLocator('command-receipt/v1', receiptRows[0]!.locator),
    accounts: receiptRows.map(({ account_id, roles }) => ({
      accountRoute: routeOf(account_id)!,
      accountId: account_id,
      roles,
    })),
  };
}

async function withErasureBarrier<T>(
  actor: AccountActor,
  partition: number,
  receive: (tx: CommandTransaction, barrier: HistoryBarrier) => Promise<T>,
): Promise<T> {
  const route = routeOf(actor.accountId)!;
  await createLifecycleCommands({ pool: f.pool, access: f.access }).tombstone(
    { actor, deadline: Date.now() + 30_000 },
    { accountId: actor.accountId, key: entryKey() },
  );
  const result = await runCommand<T>(
    f.pool,
    { maintenance: true, partition, deadline: Date.now() + 30_000 },
    async (tx) => {
      const { rows } = await tx.query<{ version: number; at: string }>(
        'SELECT version,at::text AS at FROM access.erasure WHERE route=$1 AND account_id=$2',
        [route, actor.accountId],
      );
      if (!rows[0]) throw new Error('Missing terminal Library source barrier');
      await sealHistoryAccount(tx, partition, route, actor.accountId);
      return noEffect(await receive(tx, { accountRoute: route, accountId: actor.accountId, ...rows[0] }));
    },
  );
  return result.value;
}

test('remote add and removal keep actor and curator proof through curator erasure, expiry and a late ACK', async () => {
  expect(commandHistoryKind(4000)).toBe('library.collectionBulk.target');
  const { actor } = await f.identity([...batchScopes, 'account:delete'], 2);
  const curator = await f.identity([...batchScopes, 'account:delete'], 1);
  const collection = (
    await f.commands.createCollection(
      curator.actor,
      { title: 'Remote bulk custody', visibility: 'private' },
      entryKey(),
    )
  ).value;
  await f.grant(collection.id, actor.accountId);
  const subjectId = await f.createSubject('game');
  await f.commands.addMember(
    curator.actor,
    collection.id,
    { target: { family: 'subject', id: subjectId } },
    entryKey(),
  );
  const route = routeOf(actor.accountId)!;
  const counter = await f.pool.query<{ seq: string | null }>(
    'SELECT seq::text AS seq FROM library.owner_write_counter WHERE route=$1 AND account_id=$2',
    [route, actor.accountId],
  );
  const target = {
    kind: 'subject' as const,
    collectionId: collection.id,
    subjectId,
    requestedSubjectId: null,
    expected: { kind: 'absent' as const, slotGeneration: counter.rows[0]?.seq ?? '0' },
  };
  const add = await capture(
    actor,
    {
      action: 'add_to_collection',
      collectionId: collection.id,
      destinationVisibility: collection.visibility,
      selection: { kind: 'explicit' },
    },
    [target],
  );
  const added = await executeCollectionAddTarget(add.dependencies, add.command);
  expect(added.kind).toBe('terminal');
  if (added.kind !== 'terminal') throw new Error('Expected a committed Collection add receipt');
  expect(added.evidence).not.toHaveProperty('localTarget');
  expect(await executeCollectionAddTarget(add.dependencies, add.command)).toEqual(added);
  const addReceipt = await expectTargetHistory(actor, curator.actor.accountId, added.evidence.transactionId!, false);

  const member = (
    await f.pool.query<{ memberId: string; revision: string; transactionId: string; addedAt: string }>(
      `SELECT member_id AS "memberId",member_revision::text AS revision,
        transaction_id AS "transactionId",added_at::text AS "addedAt"
       FROM library.collection_member WHERE route=$1 AND collection_id=$2 AND subject_id=$3 AND deletion_id IS NULL`,
      [routeOf(collection.id), collection.id, subjectId],
    )
  ).rows[0]!;
  const remove = await capture(
    actor,
    {
      action: 'remove_from_collection',
      collectionId: collection.id,
      destinationVisibility: collection.visibility,
      selection: { kind: 'occurrences' },
    },
    [
      {
        kind: 'occurrence',
        collectionId: collection.id,
        memberId: member.memberId,
        subjectId,
        resource: { family: 'subject', id: subjectId },
        expected: {
          memberRevision: member.revision,
          transactionId: member.transactionId,
          addedAt: member.addedAt,
        },
      },
    ],
  );
  const removed = await executeCollectionRemoveTarget(remove.dependencies, remove.command);
  expect(removed).toMatchObject({ kind: 'terminal', evidence: { outcome: 'applied' } });
  if (removed.kind !== 'terminal') throw new Error('Expected a committed Collection removal');
  expect(removed.evidence).not.toHaveProperty('localTarget');
  expect(await executeCollectionRemoveTarget(remove.dependencies, remove.command)).toEqual(removed);
  const removeReceipt = await expectTargetHistory(actor, curator.actor.accountId, removed.evidence.transactionId!, true);

  // Lose one remote response until after the retention pass. A native receipt
  // on its own must not release the manifest or allow History to infer an ACK.
  await acknowledgeCollectionBulkOutcome(add.dependencies, added.evidence);
  // The curator erases first. Its exact native proof closes the acknowledged
  // add without a second source marker. The removal is still unacknowledged.
  await withErasureBarrier(curator.actor, addReceipt.partition, async (tx, barrier) => {
    const job = {
      partition_no: addReceipt.partition,
      account_route: barrier.accountRoute,
      account_id: barrier.accountId,
    };
    expect(await libraryBulkReceiptReadiness(tx, removeReceipt, barrier)).toMatchObject({ ready: false });
    const bytes = Buffer.from(encodeLocator(addReceipt.locator));
    expect(await minimizeHistoryReceipt(tx, job, bytes, history, barrier)).toBeNull();
    expect(await recordHistoryReceivingProof(tx, barrier, addReceipt.partition, addReceipt.locator, f.pool)).toBeNull();
  });
  const expiry = { pool: f.pool, clock: () => new Date(Date.now() + 49 * 3_600_000) };
  const pending = async () =>
    (
      await f.pool.query(
        `SELECT operation_id,awaiting_history FROM library.bulk_operation
         WHERE route=$1 AND account_id=$2 ORDER BY operation_id`,
        [route, actor.accountId],
      )
    ).rows;
  const first = await expireCollectionBulkPage(expiry, route);
  expect(first?.operationId).toBe(add.command.source.id);
  await expireCollectionBulkPage(expiry, route, first!);
  expect(await pending()).toEqual([{ operation_id: remove.command.source.id, awaiting_history: true }]);
  expect(await expireCollectionBulkPage(expiry, route)).toBeNull();
  await acknowledgeCollectionBulkOutcome(remove.dependencies, removed.evidence);
  expect((await expireCollectionBulkPage(expiry, route))?.operationId).toBe(remove.command.source.id);
  expect(await pending()).toEqual([]);
  const acknowledgements = await f.pool.query(
    `SELECT r.transaction_id,r.payload_state,sha256(convert_to(r.response::text,'UTF8'))=a.evidence_digest AS exact
     FROM core.receipt r LEFT JOIN library.bulk_receipt_ack a ON a.route=$1 AND r.transaction_id=a.transaction_id
     WHERE r.partition_no=$2 AND r.principal_id=$3 AND r.command_kind='library.collectionBulk.target'
     ORDER BY r.payload_state`,
    [route, addReceipt.partition, actor.accountId],
  );
  expect(acknowledgements.rows).toEqual([
    { transaction_id: added.evidence.transactionId, payload_state: 'minimized', exact: null },
    { transaction_id: removed.evidence.transactionId, payload_state: 'present', exact: true },
  ]);

  const readiness = await withErasureBarrier(actor, addReceipt.partition, async (tx, barrier) => [
    await libraryBulkReceiptReadiness(tx, addReceipt, barrier),
    await libraryBulkReceiptReadiness(tx, removeReceipt, barrier),
  ]);
  expect(readiness).toEqual([{ ready: true }, { ready: true }]);
});

test('a sealed curator locator fence rolls back the remote target receipt and Collection effect', async () => {
  const actor = f.owner.actor;
  const curator = await f.identity(batchScopes, 2);
  const collection = (
    await f.commands.createCollection(
      curator.actor,
      { title: 'Fenced bulk custody', visibility: 'private' },
      entryKey(),
    )
  ).value;
  await f.grant(collection.id, actor.accountId);
  const subjectId = await f.createSubject('game');
  const command = await capture(
    actor,
    {
      action: 'add_to_collection',
      collectionId: collection.id,
      destinationVisibility: collection.visibility,
      selection: { kind: 'explicit' },
    },
    [
      {
        kind: 'subject',
        collectionId: collection.id,
        subjectId,
        requestedSubjectId: null,
        expected: { kind: 'absent', slotGeneration: '0' },
      },
    ],
  );
  const curatorRoute = routeOf(curator.actor.accountId)!;
  const partition = partitionOf(routeOf(collection.id)!);
  // Isolate the History writer gate while the Access account is still live.
  await f.pool.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now())', [
    curatorRoute,
    curator.actor.accountId,
  ]);
  await sealHistoryAccount(f.pool, partition, curatorRoute, curator.actor.accountId);
  await expect(executeCollectionAddTarget(command.dependencies, command.command)).rejects.toBeInstanceOf(
    HistorySealedError,
  );
  expect(
    (
      await f.pool.query(
        `SELECT 1 FROM library.collection_member
         WHERE route=$1 AND collection_id=$2 AND subject_id=$3 AND deletion_id IS NULL`,
        [routeOf(collection.id), collection.id, subjectId],
      )
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await f.pool.query(
        `SELECT 1 FROM core.receipt WHERE partition_no=$1 AND principal_id=$2
         AND command_kind='library.collectionBulk.target' AND request_digest=decode($3,'hex')`,
        [partition, actor.accountId, command.command.receipt.digest],
      )
    ).rowCount,
  ).toBe(0);
});

test('source erasure after capture prevents remote add and removal receipts and effects', async () => {
  const source = await f.identity([...batchScopes, 'account:delete'], 2);
  const curator = await f.identity(batchScopes, 1);
  const collection = (
    await f.commands.createCollection(
      curator.actor,
      { title: 'Erased source bulk custody', visibility: 'private' },
      entryKey(),
    )
  ).value;
  await f.grant(collection.id, source.actor.accountId);

  const addSubjectId = await f.createSubject('game', 'Late bulk add');
  const removeSubjectId = await f.createSubject('game', 'Late bulk removal');
  await f.commands.addMember(
    curator.actor,
    collection.id,
    { target: { family: 'subject', id: removeSubjectId } },
    entryKey(),
  );
  const member = (
    await f.pool.query<{ memberId: string; revision: string; transactionId: string; addedAt: string }>(
      `SELECT member_id AS "memberId",member_revision::text AS revision,
        transaction_id AS "transactionId",added_at::text AS "addedAt"
       FROM library.collection_member WHERE route=$1 AND collection_id=$2 AND subject_id=$3 AND deletion_id IS NULL`,
      [routeOf(collection.id), collection.id, removeSubjectId],
    )
  ).rows[0]!;
  const sourceRoute = routeOf(source.actor.accountId)!;
  const counter = await f.pool.query<{ seq: string | null }>(
    'SELECT seq::text AS seq FROM library.owner_write_counter WHERE route=$1 AND account_id=$2',
    [sourceRoute, source.actor.accountId],
  );
  const add = await capture(
    source.actor,
    {
      action: 'add_to_collection',
      collectionId: collection.id,
      destinationVisibility: collection.visibility,
      selection: { kind: 'explicit' },
    },
    [
      {
        kind: 'subject',
        collectionId: collection.id,
        subjectId: addSubjectId,
        requestedSubjectId: null,
        expected: { kind: 'absent', slotGeneration: counter.rows[0]?.seq ?? '0' },
      },
    ],
  );
  const remove = await capture(
    source.actor,
    {
      action: 'remove_from_collection',
      collectionId: collection.id,
      destinationVisibility: collection.visibility,
      selection: { kind: 'occurrences' },
    },
    [
      {
        kind: 'occurrence',
        collectionId: collection.id,
        memberId: member.memberId,
        subjectId: removeSubjectId,
        resource: { family: 'subject', id: removeSubjectId },
        expected: {
          memberRevision: member.revision,
          transactionId: member.transactionId,
          addedAt: member.addedAt,
        },
      },
    ],
  );

  await createLifecycleCommands({ pool: f.pool, access: f.access }).tombstone(
    { actor: source.actor, deadline: Date.now() + 30_000 },
    { accountId: source.actor.accountId, key: entryKey() },
  );
  const added = await executeCollectionAddTarget(add.dependencies, add.command);
  const removed = await executeCollectionRemoveTarget(remove.dependencies, remove.command);
  expect(added).toMatchObject({ kind: 'terminal', evidence: { outcome: 'denied' } });
  expect(removed).toMatchObject({ kind: 'terminal', evidence: { outcome: 'denied' } });

  expect(
    (
      await f.pool.query(
        `SELECT 1 FROM library.collection_member
         WHERE route=$1 AND collection_id=$2 AND subject_id=$3 AND deletion_id IS NULL`,
        [routeOf(collection.id), collection.id, addSubjectId],
      )
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await f.pool.query(
        `SELECT 1 FROM library.collection_member
         WHERE route=$1 AND collection_id=$2 AND member_id=$3 AND deletion_id IS NULL`,
        [routeOf(collection.id), collection.id, member.memberId],
      )
    ).rowCount,
  ).toBe(1);
  for (const command of [add.command, remove.command])
    expect(
      (
        await f.pool.query(
          `SELECT 1 FROM core.receipt WHERE partition_no=$1 AND principal_id=$2
           AND command_kind='library.collectionBulk.target' AND request_digest=decode($3,'hex')`,
          [command.receipt.partition, command.receipt.principalId, command.receipt.digest],
        )
      ).rowCount,
    ).toBe(0);
});
