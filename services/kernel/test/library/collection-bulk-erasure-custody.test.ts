import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import bulkTarget from '../../src/library/erasure-owned-bulk-target.sql';
import bulkOperation from '../../src/library/erasure-owned-bulk-operation.sql';
import { bulkErasurePosition } from '../../src/library/collection-bulk-history-consumer.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';

let db: GrowthDatabase;
beforeAll(async () => {
  db = await openGrowthDatabase();
});
afterAll(async () => {
  await db?.close();
});

test('unrelated local bulk cleanup advances while a remote receipt waits for History custody', async () => {
  const route = 0x1300;
  const accountId = newId(route);
  const [remoteOperationId, localOperationId] = [newId(route), newId(route)].sort() as [string, string];
  const localSubjectId = newId(route);
  const remoteSubjectId = newId(route);
  const remoteCollectionId = newId(0x2500);
  const now = new Date();
  const expiration = new Date(now.getTime() + 86_400_000);
  const resultsExpiration = new Date(expiration.getTime() + 86_400_000);

  for (const [operationId, request] of [
    [localOperationId, { action: 'set_status', state: 'completed', selection: { kind: 'explicit' } }],
    [
      remoteOperationId,
      { action: 'add_to_collection', collectionId: remoteCollectionId, selection: { kind: 'explicit' } },
    ],
  ] as const) {
    await db.admin.query(
      `INSERT INTO library.bulk_operation
        (route,operation_id,account_id,request,initiator,creation_receipt,source_digest,target_count,phase,
         admitted_at,expires_at,results_expire_at)
       VALUES($1,$2,$3,$4::jsonb,'{}','{}',$5,$9,'applying',$6,$7,$8)`,
      [
        route,
        operationId,
        accountId,
        JSON.stringify(request),
        'ef'.repeat(32),
        now,
        expiration,
        resultsExpiration,
        operationId === remoteOperationId ? 100 : 1,
      ],
    );
  }
  for (const [operationId, ordinal, subjectId, target] of [
    [localOperationId, 0, localSubjectId, { kind: 'subject' }],
    [remoteOperationId, 0, remoteSubjectId, { kind: 'subject', collectionId: remoteCollectionId }],
  ] as const) {
    await db.admin.query(
      `INSERT INTO library.bulk_target
        (route,operation_id,ordinal,account_id,subject_id,target_kind,target,source_digest,receipt,
         created_transaction_id,state,chunk_index)
       VALUES($1,$2,$3,$4,$5,'subject',$6::jsonb,$7,$8::jsonb,$9,'pending',0)`,
      [
        route,
        operationId,
        ordinal,
        accountId,
        subjectId,
        JSON.stringify(target),
        'ef'.repeat(32),
        JSON.stringify({
          partition: 0x250,
          principalKind: 'account',
          principalId: accountId,
          commandKind: 'library.collectionBulk.target',
          key: `${operationId}:0`,
          digest: 'cd'.repeat(32),
        }),
        newId(route),
      ],
    );
  }

  await db.admin.query(
    `INSERT INTO library.bulk_target
      (route,operation_id,ordinal,account_id,subject_id,target_kind,target,source_digest,receipt,
       created_transaction_id,state,chunk_index)
     SELECT t.route,t.operation_id,i,t.account_id,ids[i],t.target_kind,t.target,t.source_digest,
       jsonb_set(t.receipt,'{key}',to_jsonb(t.operation_id::text||':'||i::text)),t.created_transaction_id,t.state,0
     FROM library.bulk_target t CROSS JOIN (SELECT $3::uuid[] AS ids) input CROSS JOIN generate_series(1,99) i
     WHERE t.route=$1 AND t.operation_id=$2 AND t.ordinal=0`,
    [route, remoteOperationId, Array.from({ length: 99 }, () => newId(route))],
  );
  const first = bulkErasurePosition(route, null);
  const input = { route, account_id: accountId, settled: '[]' };
  const held = await bulkTarget.run(db.pool, { ...input, ...first });
  expect(held).toHaveLength(100);
  expect(held.every((row) => !row.removed)).toBeTrue();
  const end = held.at(-1)!;
  expect(end).toMatchObject({ operationId: remoteOperationId, ordinal: '99' });
  const local = await bulkTarget.run(db.pool, {
    ...input,
    ...bulkErasurePosition(route, `${end.operationId}:${end.ordinal}`),
  });
  expect(local).toEqual([{ operationId: localOperationId, ordinal: '0', removed: true }]);
  expect(
    await bulkOperation.run(db.pool, { route, account_id: accountId, after_operation: first.after_operation }),
  ).toEqual([
    { operationId: remoteOperationId, removed: false },
    { operationId: localOperationId, removed: true },
  ]);
  expect(
    (
      await db.admin.query(
        'SELECT ordinal FROM library.bulk_target WHERE route=$1 AND account_id=$2 AND operation_id=$3 ORDER BY ordinal',
        [route, accountId, remoteOperationId],
      )
    ).rows,
  ).toHaveLength(100);
});
