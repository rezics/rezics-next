import { expect, test } from 'bun:test';
import { noEffect, runCommand, type CommandTransaction } from '../../src/command/command.ts';
import { bindReceiptKeys, encodeReceiptKey } from '../../src/command/receipt-key.ts';
import { registerLibraryBulkReceiptConsumer } from '../../src/history/adapters/composition.ts';
import { sealHistoryAccount } from '../../src/history/adapters/gates.ts';
import { bulkTargetLocator } from '../../src/history/adapters/library-bulk-receipt-owner.ts';
import { libraryBulkReceiptReadiness } from '../../src/history/adapters/library-bulk-receipts.ts';
import { minimizeHistoryReceipt } from '../../src/history/adapters/receipt.ts';
import { recordHistoryReceivingProof } from '../../src/history/adapters/receiving.ts';
import { observeRetiredLibraryBulkReceipts } from '../../src/history/application/index.ts';
import type { HistoryArtifact, HistoryBarrier } from '../../src/history/contract/index.ts';
import {
  ACCOUNT_ROLE_BITS as bits,
  encodeLocator,
  HistoryRegistry,
  LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
} from '../../src/history/contract/index.ts';
import type { TargetEvidence } from '../../src/library/bulk-contract.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';
import { openGrowthDatabase } from '../support/growth.ts';

const sourceRoute = 0x1200;
const targetRoute = 0x2410;
const accountId = newId(sourceRoute);
const operationId = newId(sourceRoute);
const collectionId = newId(targetRoute);
const sourceDigest = 'ab'.repeat(32);
const rawReceiptKey = `${operationId}:0`;
const keyRing: KeyRing = { current: 2, keys: new Map<number, Uint8Array>([[2, Buffer.alloc(32, 17)]]) };
const targetReceiptToken = encodeReceiptKey(
  keyRing,
  'library.collectionBulk.target',
  { kind: 'account', id: accountId },
  rawReceiptKey,
);
const receipt = {
  partition: partitionOf(targetRoute),
  principalKind: 'account' as const,
  principalId: accountId,
  commandKind: 'library.collectionBulk.target' as const,
  key: rawReceiptKey,
  digest: 'cd'.repeat(32),
};
const transactionId = newId(targetRoute);
const evidence: TargetEvidence = {
  operationId,
  ordinal: '0',
  sourceDigest,
  receipt,
  transactionId,
  outcome: 'applied',
  reason: null,
  resultingMemberId: newId(targetRoute),
};
const artifact: HistoryArtifact = {
  partition: partitionOf(targetRoute),
  locator: {
    artifactType: 'command-receipt/v1',
    partitionNo: partitionOf(targetRoute),
    principalKind: 'account',
    principalId: accountId,
    commandKindId: LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
    keyVersion: 2,
    keyToken: Buffer.from(targetReceiptToken.split('.')[2]!, 'base64url').toString('hex'),
  },
  accounts: [
    { accountRoute: sourceRoute, accountId, roles: bits.actor | bits.principal | bits['acting-human'] },
    { accountRoute: targetRoute, accountId: newId(targetRoute), roles: bits.owner },
  ],
};
const barrier: HistoryBarrier = {
  accountRoute: sourceRoute,
  accountId,
  version: 4,
  at: '2026-11-14T10:00:00.000Z',
};

function transaction(input: {
  sourceEvidence: TargetEvidence | null;
  sourceState: string;
  barrierVersion?: number;
  sourceBarrier?: null;
  receiptTransactionId?: string | null;
  response?: unknown;
}) {
  const source = {
    phase: 'applying',
    confirmed: true,
    sourceDigest,
    request: { action: 'add_to_collection', collectionId },
    target: { kind: 'subject', collectionId },
    receipt,
    state: input.sourceState,
    reason: input.sourceEvidence?.reason ?? null,
    resultingMemberId: input.sourceEvidence?.resultingMemberId ?? null,
    evidence: input.sourceEvidence,
  };
  const exactReceipt = {
    idempotencyKey: targetReceiptToken,
    digest: Buffer.from(receipt.digest, 'hex'),
    transactionId: input.receiptTransactionId === undefined ? transactionId : input.receiptTransactionId,
    payloadState: 'present' as const,
    response: input.response === undefined ? evidence : input.response,
  };
  const tx = {
    async query(sql: string) {
      if (sql.includes('FROM core.receipt')) return { rows: [exactReceipt] };
      if (sql.includes('FROM library.bulk_operation')) return { rows: [source] };
      if (sql.includes('FROM access.erasure') && input.sourceBarrier === null) return { rows: [] };
      if (sql.includes('FROM access.erasure'))
        return { rows: [{ version: input.barrierVersion ?? barrier.version, at: barrier.at }] };
      throw new Error(`Unexpected custody query: ${sql}`);
    },
  };
  bindReceiptKeys(tx, keyRing);
  return tx as unknown as CommandTransaction;
}

test('History accepts the exact committed source acknowledgement and tombstone-before-ack closure only', async () => {
  const acknowledged = await libraryBulkReceiptReadiness(
    transaction({ sourceEvidence: evidence, sourceState: 'applied' }),
    artifact,
    barrier,
  );
  expect(acknowledged).toEqual({ ready: true });

  const tombstonedBeforeAck = await libraryBulkReceiptReadiness(
    transaction({ sourceEvidence: null, sourceState: 'pending' }),
    artifact,
    barrier,
  );
  expect(tombstonedBeforeAck).toEqual({ ready: true });

  const pendingConsumer = await libraryBulkReceiptReadiness(
    transaction({ sourceEvidence: null, sourceState: 'pending', sourceBarrier: null }),
    artifact,
    barrier,
  );
  expect(pendingConsumer).toMatchObject({ ready: false });

  const changedBarrier = await libraryBulkReceiptReadiness(
    transaction({ sourceEvidence: null, sourceState: 'pending', barrierVersion: barrier.version + 1 }),
    artifact,
    barrier,
  );
  expect(changedBarrier).toMatchObject({ ready: false });

  const curator = artifact.accounts[1]!;
  const wrongBarrier = await libraryBulkReceiptReadiness(
    transaction({ sourceEvidence: null, sourceState: 'reconciling' }),
    artifact,
    { ...barrier, accountId: curator.accountId, accountRoute: curator.accountRoute },
  );
  expect(wrongBarrier).toMatchObject({ ready: false });

  const changedAcknowledgement = await libraryBulkReceiptReadiness(
    transaction({
      sourceEvidence: { ...evidence, resultingMemberId: newId(targetRoute) },
      sourceState: 'applied',
    }),
    artifact,
    barrier,
  );
  expect(changedAcknowledgement).toMatchObject({ ready: false });

  const missingTransaction = await libraryBulkReceiptReadiness(
    transaction({
      sourceEvidence: null,
      sourceState: 'pending',
      receiptTransactionId: null,
      response: { ...evidence, transactionId: null },
    }),
    artifact,
    barrier,
  );
  expect(missingTransaction).toMatchObject({ ready: false });
});

test('a neighbouring route needs the exact archived acknowledgement and a current proof after curator erasure', async () => {
  const db = await openGrowthDatabase();
  try {
    const destination = sourceRoute + 1;
    const partition = partitionOf(destination);
    expect(partition).toBe(partitionOf(sourceRoute));
    const history = new HistoryRegistry();
    registerLibraryBulkReceiptConsumer({ history });
    await runCommand(db.pool, { maintenance: true, partition, deadline: Date.now() + 30_000 }, async (tx) => {
      await tx.query('SAVEPOINT fixture');
      bindReceiptKeys(tx, keyRing);
      const locator = bulkTargetLocator(partition, accountId, targetReceiptToken)!;
      const accounts = [
        artifact.accounts[0]!,
        { accountId: newId(destination), accountRoute: destination, roles: bits.owner },
      ];
      const remote = {
        ...evidence,
        receipt: { ...receipt, partition },
        transactionId: newId(destination),
        resultingMemberId: newId(destination),
      };
      await tx.query(
        `INSERT INTO core.receipt(partition_no,principal_kind,principal_id,command_kind,idempotency_key,
        request_digest,transaction_id,epoch,position,history_kind_id,history_roles,response)
       VALUES($1,'account',$2,$3,$4,$5,$6,1,1,4000,2,$7)`,
        [
          partition,
          accountId,
          receipt.commandKind,
          targetReceiptToken,
          Buffer.from(receipt.digest, 'hex'),
          remote.transactionId,
          remote,
        ],
      );
      for (const ref of accounts) {
        await tx.query(
          `INSERT INTO core.history_locator(partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version)
         VALUES($1,$2,$3,'command-receipt/v1',$4,$5,1)`,
          [partition, ref.accountRoute, ref.accountId, Buffer.from(encodeLocator(locator)), ref.roles],
        );
      }
      const curator = accounts[1]!;
      await tx.query(
        `INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES
       ($1,$2,'actor','active',$2),($3,$4,'actor','deleted',$4)`,
        [sourceRoute, accountId, destination, curator.accountId],
      );
      const erased = await tx.query<{ version: number; at: string }>(
        'INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now()) RETURNING version,at::text',
        [destination, curator.accountId],
      );
      const erasedCurator = { accountId: curator.accountId, accountRoute: destination, ...erased.rows[0]! };
      await sealHistoryAccount(tx, partition, destination, curator.accountId);
      const ready = () => libraryBulkReceiptReadiness(tx, { partition, locator, accounts }, erasedCurator);
      const acknowledge = (value: TargetEvidence) =>
        tx.query(
          `INSERT INTO library.bulk_receipt_ack(route,transaction_id,evidence_digest)
       VALUES($1,$2,sha256(convert_to($3::jsonb::text,'UTF8')))`,
          [sourceRoute, remote.transactionId, value],
        );
      expect(await ready()).toMatchObject({ ready: false });
      await tx.query('SAVEPOINT mismatched');
      await acknowledge({ ...remote, resultingMemberId: newId(destination) });
      expect(await ready()).toMatchObject({ ready: false });
      await tx.query('ROLLBACK TO SAVEPOINT mismatched');
      await acknowledge(remote);
      expect(await ready()).toEqual({ ready: true });
      await tx.query('SAVEPOINT conflict');
      await tx.query(
        `INSERT INTO library.bulk_target(route,operation_id,ordinal,account_id,subject_id,target_kind,
        target,source_digest,receipt,created_transaction_id,state,chunk_index)
       VALUES($1,$2,0,$3,$4,'subject','{}',$5,$6,$7,'pending',0)`,
        [sourceRoute, operationId, accountId, newId(sourceRoute), sourceDigest, remote.receipt, newId(sourceRoute)],
      );
      expect(await ready()).toMatchObject({ ready: false });
      await tx.query('ROLLBACK TO SAVEPOINT conflict');
      const encoded = Buffer.from(encodeLocator(locator));
      const job = { partition_no: partition, account_route: destination, account_id: curator.accountId };
      expect(await minimizeHistoryReceipt(tx, job, encoded, history, erasedCurator)).toBeNull();
      const observe = () =>
        observeRetiredLibraryBulkReceipts(tx, {
          accountId,
          accountRoute: sourceRoute,
          operationId,
          partition,
          ordinals: [0n],
        });
      expect((await observe()).size).toBe(0);
      expect(await recordHistoryReceivingProof(tx, erasedCurator, partition, locator, db.pool)).toBeNull();
      expect((await observe()).get(0n)).toBe(remote.transactionId);
      // An unlocked present copy under another retained key still defeats uniqueness.
      await tx.query('SAVEPOINT duplicate');
      await tx.query(
        `INSERT INTO core.receipt(partition_no,principal_kind,principal_id,command_kind,idempotency_key,
          request_digest,transaction_id,epoch,position,response)
         VALUES($1,'account',$2,$3,$4,$5,$6,1,1,'{}')`,
        [
          partition,
          accountId,
          receipt.commandKind,
          rawReceiptKey,
          Buffer.from(receipt.digest, 'hex'),
          newId(destination),
        ],
      );
      expect((await observe()).size).toBe(0);
      await tx.query('ROLLBACK TO SAVEPOINT duplicate');
      // The live actor is still pending. Its role remains part of the curator's proof.
      await tx.query(
        `UPDATE core.history_locator SET roles=$5 WHERE partition_no=$1 AND account_route=$2
       AND account_id=$3 AND locator=$4 AND artifact_type='command-receipt/v1'`,
        [partition, sourceRoute, accountId, encoded, bits.actor | bits.principal],
      );
      expect((await observe()).size).toBe(0);
      await tx.query('ROLLBACK TO SAVEPOINT fixture');
      return noEffect(null);
    });
  } finally {
    await db.close();
  }
});
