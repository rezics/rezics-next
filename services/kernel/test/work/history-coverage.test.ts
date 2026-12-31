import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { Pool, type PoolClient } from 'pg';
import { installDbosSchema, migrateExisting } from '../../scripts/migrations.ts';
import { encodeLocator, type HistoryBarrier } from '../../src/history/contract/index.ts';
import { newId } from '../../src/route/route.ts';
import { lockHistorySdkCoverage } from '../../src/work/adapters/history-coverage.ts';
import { createWorkClient, type WorkClient } from '../../src/work/client.ts';
import { receiveHistoryWork } from '../../src/work/history-enqueue.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const timeout = 180_000;
const route = 64;
function empty() {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = '/template0';
  return openIsolatedDatabase(url);
}

// Other suites deliberately create unsupported rows. Only a new installation
// can give this suite a positive start witness. Never reset a shared database.
let template: Awaited<ReturnType<typeof empty>>;
beforeAll(async () => {
  template = await empty();
  migrateExisting(template.url);
}, timeout);
afterAll(async () => {
  await template?.close();
});

async function isolated(body: (db: Pool, work: WorkClient) => Promise<void>) {
  const copy = await openIsolatedDatabase(new URL(template.url));
  const db = new Pool({ connectionString: copy.url, max: 4 });
  let work: WorkClient | undefined;
  try {
    work = await createWorkClient(copy.url, db);
    await body(db, work);
  } finally {
    await closeDatabaseResources(() => work?.close(), () => db.end(), () => copy.close());
  }
}

async function transaction<T>(db: Pool, body: (tx: PoolClient) => Promise<T>) {
  const tx = await db.connect();
  try {
    await tx.query('BEGIN');
    const value = await body(tx);
    await tx.query('COMMIT');
    return value;
  } catch (error) {
    await tx.query('ROLLBACK');
    throw error;
  } finally {
    tx.release();
  }
}

async function erasure(db: Pool, accountId = newId(route)): Promise<HistoryBarrier> {
  await db.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','deleted',$2)",
    [route, accountId],
  );
  const { rows } = await db.query<{ version: number; at: string }>(
    'INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now()) RETURNING version,at::text',
    [route, accountId],
  );
  return { accountId, accountRoute: route, ...rows[0]! };
}

function cut(db: Pool, barrier: HistoryBarrier, partition = 0, epoch = 1) {
  return transaction(db, async (tx) => {
    await tx.query(
      `INSERT INTO core.history_seal(partition_no,account_route,account_id,barrier_id,phase)
       VALUES($1,$2,$3,$3,'sealed') ON CONFLICT(partition_no,account_route,account_id)
       DO UPDATE SET phase='sealed',barrier_id=EXCLUDED.account_id`,
      [partition, route, barrier.accountId],
    );
    return lockHistorySdkCoverage(tx, barrier, partition, epoch);
  });
}

test('a deleted raw SDK root remains charged, while rollback never acquires history', async () => {
  await isolated(async (db, work) => {
    const barrier = await erasure(db);
    const first = await cut(db, barrier);
    expect(first.state).toBe('covered');
    expect((await cut(db, barrier, 0, 2)).state).toBe('pending');
    expect((await cut(db, { ...barrier, version: 2 })).state).toBe('pending');
    const workflowID = crypto.randomUUID();
    const options = { workflowID, workflowName: 'commerce.creatorSales', queueName: 'workflows' };
    await expect(
      transaction(db, async (tx) => {
        await work.enqueueInTransaction(tx, options, { accountId: barrier.accountId });
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');
    expect(await cut(db, barrier)).toEqual(first);
    expect((await db.query('SELECT core.work_history_transfer_clean() AS clean')).rows[0].clean).toBe(true);
    await work.enqueue(options, { accountId: barrier.accountId });
    await work.deleteWorkflows([workflowID], false);
    expect((await db.query('SELECT FROM dbos.workflow_status WHERE workflow_uuid=$1', [workflowID])).rowCount).toBe(0);
    expect(await cut(db, barrier)).toEqual({ state: 'pending', gap: 'sdk-owner-unmapped' });
    expect((await db.query('SELECT core.work_history_transfer_clean() AS clean')).rows[0].clean).toBe(false);
    await expect(db.query('DELETE FROM core.work_history_sdk')).rejects.toThrow('Permanent work history evidence');
  });
}, timeout);

test('an open source is charged to each real role until admission of the matching receiving work', async () => {
  await isolated(async (db, work) => {
    const workflowId = crypto.randomUUID();
    const accounts = [newId(route), newId(route)].sort();
    const intent = { queue: 'maintenance', workflowId, workflowName: 'fixture.owned', input: { accounts } };
    const scope = {
      artifactType: 'durable-work/v1',
      accounts: accounts.map((accountId, index) => ({ accountId, accountRoute: route, roles: index + 1 })),
    };
    const owner = 'fixture.owned';
    const digest = createHash('sha256').update(canonicalize({ intent, scope, owner })!).digest();
    const key = Buffer.from(encodeLocator({ artifactType: 'durable-work/v1', workId: workflowId }));
    await transaction(db, async (tx) => {
      await tx.query(
        `INSERT INTO core.history_work(partition_no,work_id,request_digest,owner,request,scope,source_partition,source_transaction)
         VALUES(4,$1,$2,$3,$4,$5,4,gen_random_uuid())`,
        [workflowId, digest, owner, intent, scope],
      );
      for (const ref of scope.accounts)
        await tx.query(
          `INSERT INTO core.history_locator(partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version)
           VALUES(4,$1,$2,'durable-work/v1',$3,$4,1)`,
          [route, ref.accountId, key, ref.roles],
        );
    });
    const first = await erasure(db, accounts[0]);
    const second = await erasure(db, accounts[1]);
    for (const barrier of [first, second])
      expect(await cut(db, barrier, 4)).toEqual({ state: 'pending', gap: 'sdk-receiving-home-pending' });
    expect((await cut(db, await erasure(db), 4)).state).toBe('covered');
    expect(await receiveHistoryWork(db, work, 4, workflowId)).toBe('admitted');
    expect(await receiveHistoryWork(db, work, 4, workflowId)).toBe('admitted');
    for (const barrier of [first, second]) {
      expect((await cut(db, barrier, 4)).state).toBe('covered');
      expect((await cut(db, barrier)).state).toBe('covered');
    }
    expect((await db.query('SELECT FROM core.work_history_sdk WHERE kind=\'scoped\'')).rowCount).toBe(1);
  });
}, timeout);

test('the real retention timer and opaque erasure turn bind, but a later checkpoint is still observed', async () => {
  await isolated(async (db, work) => {
    const barrier = await erasure(db);
    const progress = newId(route);
    await db.query(
      'INSERT INTO access.erasure_native_progress(route,account_id,progress_id) VALUES($1,$2,$3)',
      [route, barrier.accountId, progress],
    );
    const workflowID = `erasure:${progress}`;
    await work.enqueue({ workflowID, workflowName: 'access.erasure', queueName: 'maintenance' }, progress);
    await db.query(
      `INSERT INTO dbos.application_versions(version_id,version_name,application_name)
       VALUES(gen_random_uuid(),'coverage-fixture','rezics-kernel')`,
    );
    const scheduleName = 'kernel.workflowRetention.every-10-minutes';
    await work.applySchedules([
      {
        scheduleName,
        workflowName: 'kernel.workflowRetention',
        schedule: '*/10 * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
    ]);
    const ticks = await work.backfillSchedule(
      scheduleName,
      new Date('2026-01-01T00:09:59Z'),
      new Date('2026-01-01T00:10:01Z'),
    );
    expect(ticks).toHaveLength(1);
    expect((await cut(db, barrier)).state).toBe('covered');
    expect((await db.query("SELECT FROM core.work_history_sdk WHERE kind='job'")).rowCount).toBe(2);

    await db.query(
      `INSERT INTO dbos.operation_outputs(workflow_uuid,function_id,function_name,output)
       VALUES($1,1,'access.erasure.advance',$2)`,
      [workflowID, JSON.stringify({ json: barrier.accountId, __dbos_serializer: 'superjson' })],
    );
    await work.deleteWorkflows([workflowID], false);
    expect(await cut(db, barrier)).toEqual({ state: 'pending', gap: 'sdk-step-output-unverified' });
  });
}, timeout);

test('only the matching coordinate-only completion covers the original event role', async () => {
  await isolated(async (db, work) => {
    const accountId = newId(route);
    const consumer = 'fixture_consumer';
    const workflowID = `fx:1:4:3:0:${consumer}`;
    const key = Buffer.from(encodeLocator({
      artifactType: 'outbox-event/v1', partitionNo: 4, position: 3n, eventSeq: 0,
    }));
    await transaction(db, async (tx) => {
      await tx.query(
        `INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data,history_roles)
         VALUES(4,3,0,1,1,gen_random_uuid(),'fixture.changed',$1,'{}',1)`,
        [accountId],
      );
      await tx.query(
        `INSERT INTO core.history_locator(partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version)
         VALUES(4,$1,$2,'outbox-event/v1',$3,1,1)`,
        [route, accountId, key],
      );
      await tx.query(
        'INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id) VALUES(4,3,0,$1,$2)',
        [consumer, workflowID],
      );
    });
    await work.enqueue(
      { workflowID, workflowName: 'effect', queueName: 'effects', queuePartitionKey: `${consumer}:4` },
      consumer,
      { source: 'urn:rezics:log:4.1', sequence: '0000000000000000003', type: 'fixture.changed' },
    );
    const barrier = await erasure(db, accountId);
    await work.deleteWorkflows([workflowID], false);
    expect(await cut(db, barrier)).toEqual({ state: 'pending', gap: 'sdk-coordinate-receipt-pending' });
    expect((await cut(db, await erasure(db))).state).toBe('covered');
    await db.query(
      "UPDATE core.history_event_consumer SET state='completed',coordinate_only=true WHERE workflow_id=$1",
      [workflowID],
    );
    expect((await cut(db, barrier)).state).toBe('covered');
  });
}, timeout);

test('an interrupted schema reservation cannot be retried as a fresh origin', async () => {
  const copy = await empty();
  const db = new Pool({ connectionString: copy.url });
  try {
    await db.query('CREATE SCHEMA dbos');
    installDbosSchema(copy.url);
    const read = async () =>
      (await db.query('SELECT installation,origin,missed FROM dbos.workflow_history_control WHERE singleton')).rows[0];
    const prior = await read();
    expect(prior).toMatchObject({ origin: false, missed: false });
    installDbosSchema(copy.url);
    expect(await read()).toEqual(prior);
  } finally {
    await closeDatabaseResources(() => db.end(), () => copy.close());
  }
}, timeout);

test('a copy committed before the Kernel bind survives deletion and SDK migration retry', async () => {
  const copy = await empty();
  const db = new Pool({ connectionString: copy.url });
  let work: WorkClient | undefined;
  try {
    installDbosSchema(copy.url);
    const before = (await db.query('SELECT installation,origin,missed FROM dbos.workflow_history_control')).rows[0];
    expect(before).toMatchObject({ origin: true, missed: false });
    work = await createWorkClient(copy.url, db);
    const workflowID = crypto.randomUUID();
    await work.enqueue({ workflowID, workflowName: 'fixture.early', queueName: 'maintenance' });
    await work.deleteWorkflows([workflowID], false);
    installDbosSchema(copy.url);
    const after = (await db.query('SELECT installation,origin,missed FROM dbos.workflow_history_control')).rows[0];
    expect(after).toEqual({ ...before, missed: true });
    await expect(db.query('UPDATE dbos.workflow_history_control SET missed=false')).rejects.toThrow(
      'Immutable workflow history origin',
    );
  } finally {
    await closeDatabaseResources(() => work?.close(), () => db.end(), () => copy.close());
  }
}, timeout);

test('a missing source role revokes nonzero homes even after a distinct root-level gap', async () => {
  await isolated(async (db, work) => {
    const barrier = await erasure(db);
    await work.enqueue({ workflowID: crypto.randomUUID(), workflowName: 'unknown', queueName: 'maintenance' });
    expect((await cut(db, barrier, 4)).state).toBe('covered');
    const workflowId = crypto.randomUUID();
    await db.query(
      `INSERT INTO core.history_work(partition_no,work_id,request_digest,owner,request,scope,source_partition,source_transaction)
       VALUES(4,$1,$2,'fixture.owned',$3,$4,4,gen_random_uuid())`,
      [
        workflowId,
        Buffer.alloc(32),
        { workflowId, workflowName: 'fixture.owned', queue: 'maintenance', input: { accounts: [barrier.accountId] } },
        { artifactType: 'durable-work/v1', accounts: [{ accountRoute: route, accountId: barrier.accountId, roles: 1 }] },
      ],
    );
    expect(await cut(db, barrier, 4)).toEqual({ state: 'pending', gap: 'sdk-source-unverified' });
  });
}, timeout);
