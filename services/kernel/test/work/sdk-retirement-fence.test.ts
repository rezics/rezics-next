import { afterAll, expect, test } from 'bun:test';
import { DBOSClient, WorkflowRetirementBudgetError } from '@dbos-inc/dbos-sdk';
import pg from 'pg';
import { createWorkClient, hasRetainedWorkCopies } from '../../src/work/client.ts';
import {
  invokeSdkWorkflowRetirement,
  readSdkWorkflowRetirement,
  retireSdkWorkflowWriters,
  SDK_RETIREMENT_DISPATCH,
  supportsBoundedSdkRetirement,
} from '../../src/work/sdk-retirement-fence.ts';
import { failConnect, loseCommitOnce } from './support/sdk-retirement-invocation.ts';
import { fixture } from './support/process.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const database = new pg.Pool({ connectionString: databaseUrl, max: 4 });
// Constructed before retirement; these clients do not own writer admission.
const client = await createWorkClient(databaseUrl);
const owned = new Set<string>();
function id(): string {
  const value = `writer-fence:${crypto.randomUUID()}`;
  owned.add(value);
  return value;
}
const options = (workflowID: string) => ({ workflowID, workflowName: 'fixture.work', queueName: 'workflows' });

afterAll(async () => {
  await client.deleteWorkflows([...owned], false);
  await client.close();
  await database.end();
});

// Actual pinned native family, including non-FK payload tables. No trigger bypass or replacement writer.
const family = [
  [
    'workflow_status',
    'workflow_uuid',
    'status',
    `INSERT INTO dbos.workflow_status (workflow_uuid,status,name) VALUES ($1,'SUCCESS','fixture.work')`,
  ],
  [
    'workflow_input',
    'workflow_uuid',
    'inputs',
    `INSERT INTO dbos.workflow_input (workflow_uuid,inputs) VALUES ($1,'["input"]')
     ON CONFLICT (workflow_uuid) DO UPDATE SET inputs=EXCLUDED.inputs`,
  ],
  [
    'workflow_output',
    'workflow_uuid',
    'output',
    `INSERT INTO dbos.workflow_output (workflow_uuid,output,error) VALUES ($1,'"output"',NULL)`,
  ],
  [
    'operation_outputs',
    'workflow_uuid',
    'output',
    `INSERT INTO dbos.operation_outputs (workflow_uuid,function_id,function_name,output,error)
     VALUES ($1,1,'fixture.step','"step"',NULL)`,
  ],
  [
    'workflow_events',
    'workflow_uuid',
    'value',
    `INSERT INTO dbos.workflow_events (workflow_uuid,key,value) VALUES ($1,'event','"event"')`,
  ],
  [
    'workflow_events_history',
    'workflow_uuid',
    'value',
    `INSERT INTO dbos.workflow_events_history (workflow_uuid,function_id,key,value)
     VALUES ($1,1,'event','"history"')`,
  ],
  [
    'notifications',
    'destination_uuid',
    'message',
    `INSERT INTO dbos.notifications (destination_uuid,message_uuid,topic,message,serialization)
     VALUES ($1,$1||':message','topic','"message"','portable_json')`,
  ],
  [
    'streams',
    'workflow_uuid',
    'value',
    `INSERT INTO dbos.streams (workflow_uuid,key,value,"offset",function_id,serialization)
     VALUES ($1,'stream','"stream"',0,1,'portable_json')`,
  ],
] as const;

test('repeated SDK writes hold the permanent live fence without replacing its tuple', async () => {
  const workflowID = id();
  await client.enqueue(options(workflowID), workflowID);
  const fence = async () => (await database.query(
    'SELECT generation::text, xmin::text, ctid::text FROM dbos.workflow_writer_fences WHERE workflow_uuid=$1',
    [workflowID],
  )).rows;
  const first = await fence();
  expect(first).toHaveLength(1);
  expect(first[0].generation).toBe('1');
  await database.query('UPDATE dbos.workflow_status SET recovery_attempts=recovery_attempts+1 WHERE workflow_uuid=$1', [
    workflowID,
  ]);
  await client.send(workflowID, 'before retirement');
  expect(await fence()).toEqual(first);
  await retireSdkWorkflowWriters(workflowID, client);
  expect((await fence())[0].generation).toBe('2');
  await expect(client.send(workflowID, 'after retirement')).rejects.toThrow('permanently retired');
});

test('Permanent SDK writer refusal omits private workflow identity', async () => {
  const accountSuffix = `account:${crypto.randomUUID()}`;
  const workflowID = `writer-fence:${accountSuffix}`;
  owned.add(workflowID);
  await client.enqueue(options(workflowID), workflowID);
  await retireSdkWorkflowWriters(workflowID, client);
  const refusal: unknown = await database.query(family[0][3], [workflowID]).then(() => null, (error) => error);
  expect(refusal).toMatchObject({ code: 'P0001', message: 'DBOS workflow writer is permanently retired' });
  const diagnostic = `${String(refusal)} ${JSON.stringify(refusal)}`;
  expect(diagnostic).not.toContain(workflowID);
  expect(diagnostic).not.toContain(accountSuffix);
});

test('retirement waits for the native writer COMMIT and has no global lock', async () => {
  const workflowID = id();
  const otherID = id();
  await client.enqueue(options(workflowID), workflowID);
  const writer = await database.connect();
  const retirementPool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  const retiringClient = await DBOSClient.create({
    systemDatabaseUrl: databaseUrl,
    systemDatabasePool: retirementPool,
  });
  let retirement: ReturnType<typeof retireSdkWorkflowWriters> | undefined;
  try {
    const writerPid = (await writer.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    const retirementPid = (await retirementPool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    await writer.query('BEGIN');
    await writer.query(family[2][3], [workflowID]);
    retirement = retireSdkWorkflowWriters(workflowID, retiringClient);
    // Observe the real native lock wait, never infer closure from a timing delay.
    const deadline = Date.now() + 5_000;
    while (true) {
      const { rows } = await database.query<{ blockers: number[] }>('SELECT pg_blocking_pids($1) AS blockers', [
        retirementPid,
      ]);
      if (rows[0]!.blockers.includes(writerPid)) break;
      if (Date.now() > deadline) throw new Error('Retirement did not serialize with the in-flight native writer');
      await Bun.sleep(10);
    }
    await client.enqueue(options(otherID), otherID);
    const unrelated = await retireSdkWorkflowWriters(otherID, client);
    expect(unrelated.workflowID).toBe(otherID);
    await client.deleteWorkflows([otherID], false);
    await writer.query('COMMIT');
    const receipt = await retirement;
    expect(receipt.workflowID).toBe(workflowID);
    expect(receipt.generation).toBe('2');
    expect(receipt.closureID).toMatch(/^[0-9a-f-]{36}$/);
    expect(receipt.closedAt).toBeGreaterThan(0);
    expect(await readSdkWorkflowRetirement(workflowID, client)).toEqual(receipt);
    expect(await retireSdkWorkflowWriters(workflowID, client)).toEqual(receipt);
    expect(
      (await database.query('SELECT output FROM dbos.workflow_output WHERE workflow_uuid=$1', [workflowID])).rows,
    ).toEqual([{ output: '"output"' }]);
    // Technical closure neither changes workflow status nor purges its retained input/output.
    expect((await client.getWorkflow(workflowID))?.status).toBe('ENQUEUED');
    await client.deleteWorkflows([workflowID], false);
    expect(await readSdkWorkflowRetirement(workflowID, client)).toEqual(receipt);
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
    await retirement?.catch(() => undefined);
    await retiringClient.destroy();
    await retirementPool.end();
  }
}, 30_000);

test('every native family rejects late inserts, updates and restore replay after execution deletion', async () => {
  const workflowID = id();
  const forkID = id();
  await client.enqueue(options(workflowID), workflowID);
  await database.query(`UPDATE dbos.workflow_status SET status='SUCCESS',queue_name=NULL WHERE workflow_uuid=$1`, [
    workflowID,
  ]);
  for (const entry of family.slice(1)) await database.query(entry[3], [workflowID]);
  const before: unknown[] = [];
  for (const [table, key] of family) {
    before.push((await database.query(`SELECT * FROM dbos.${table} WHERE ${key}=$1`, [workflowID])).rows);
  }
  const oldSnapshot = await database.connect();
  const transaction = await database.connect();
  try {
    await oldSnapshot.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await oldSnapshot.query('SELECT * FROM dbos.workflow_writer_fences WHERE workflow_uuid=$1', [workflowID]);
    const receipt = await retireSdkWorkflowWriters(workflowID, client);
    const after: unknown[] = [];
    for (const [table, key, column, insert] of family) {
      after.push((await database.query(`SELECT * FROM dbos.${table} WHERE ${key}=$1`, [workflowID])).rows);
      await expect(database.query(insert, [workflowID])).rejects.toThrow('permanently retired');
      await expect(
        database.query(`UPDATE dbos.${table} SET ${column}=${column} WHERE ${key}=$1`, [workflowID]),
      ).rejects.toThrow('permanently retired');
    }
    expect(after).toEqual(before);
    await expect(client.enqueue(options(workflowID), workflowID)).rejects.toThrow('permanently retired');
    await expect(client.resumeWorkflow(workflowID)).rejects.toThrow('permanently retired');
    await expect(client.rewindWorkflow(workflowID, { startStep: 0 })).rejects.toThrow('permanently retired');
    await expect(client.forkWorkflow(workflowID, 0, { newWorkflowID: forkID })).rejects.toThrow('permanently retired');
    await expect(client.send(workflowID, 'late-message')).rejects.toThrow('permanently retired');
    await transaction.query('BEGIN');
    await expect(client.enqueueInTransaction(transaction, options(workflowID), workflowID)).rejects.toThrow(
      'permanently retired',
    );
    await transaction.query('ROLLBACK');
    await expect(oldSnapshot.query(family[1][3], [workflowID])).rejects.toMatchObject({ code: '40001' });
    await oldSnapshot.query('ROLLBACK');
    // Supported deletion owns physical cleanup; the tombstone is independent of every family below.
    await client.deleteWorkflows([workflowID], false);
    expect(await readSdkWorkflowRetirement(workflowID, client)).toEqual(receipt);
    for (const [table, key, , insert] of family) {
      expect((await database.query(`SELECT 1 FROM dbos.${table} WHERE ${key}=$1`, [workflowID])).rows).toEqual([]);
      await expect(database.query(insert, [workflowID])).rejects.toThrow('permanently retired');
    }
    expect(await hasRetainedWorkCopies(transaction, workflowID)).toBe(false);
    await expect(client.enqueue(options(workflowID), workflowID)).rejects.toThrow('permanently retired');
    // A replay restoring status cannot create a fresh generation from the deleted dedup identity.
    await expect(database.query(family[0][3], [workflowID])).rejects.toThrow('permanently retired');
    await expect(
      database.query('DELETE FROM dbos.workflow_writer_fences WHERE workflow_uuid=$1', [workflowID]),
    ).rejects.toThrow('identity is permanent');
    await expect(
      database.query(
        'UPDATE dbos.workflow_writer_fences SET generation=1,closure_id=NULL,closed_at=NULL WHERE workflow_uuid=$1',
        [workflowID],
      ),
    ).rejects.toThrow('closure is immutable');
    expect(await retireSdkWorkflowWriters(workflowID, client)).toEqual(receipt);
    expect(await readSdkWorkflowRetirement(forkID, client)).toBeNull();
    const absentReceipt = await retireSdkWorkflowWriters(forkID, client);
    await expect(client.enqueue(options(forkID), forkID)).rejects.toThrow('permanently retired');
    expect(await readSdkWorkflowRetirement(forkID, client)).toEqual(absentReceipt);
  } finally {
    await oldSnapshot.query('ROLLBACK');
    await transaction.query('ROLLBACK');
    oldSnapshot.release();
    transaction.release();
  }
}, 30_000);

test('Native SDK permanent workflow writer fence', async () => {
  const workflowID = id();
  const destinationID = id();
  const unrelatedID = id();
  // The existing worker fixture starts and pauses in its ordinary registered native step.
  // Its sendFromStep body and owner check are the original pinned SDK path, unchanged by the patch.
  await client.enqueue(options(destinationID), destinationID);
  await database.query(`UPDATE dbos.workflow_status SET status='SUCCESS',queue_name=NULL WHERE workflow_uuid=$1`, [
    destinationID,
  ]);
  const closedBeforeClaim = id();
  await client.enqueue(options(closedBeforeClaim), closedBeforeClaim);
  await retireSdkWorkflowWriters(closedBeforeClaim, client);
  const runtime = fixture('worker');
  try {
    await runtime.until('worker-ready');
    await client.enqueue(options(workflowID), workflowID, destinationID);
    await runtime.until(`started:${workflowID}`);
    const receipt = await retireSdkWorkflowWriters(workflowID, client);
    expect((await client.getWorkflow(workflowID))?.status).toBe('PENDING');
    await runtime.until(`finished:${workflowID}`);
    const unrelated = await client.enqueue(options(unrelatedID), unrelatedID);
    expect(await unrelated.getResult()).toBe(unrelatedID);
    expect((await client.getWorkflow(closedBeforeClaim))?.status).toBe('ENQUEUED');
    expect(
      (await database.query('SELECT 1 FROM dbos.notifications WHERE destination_uuid=$1', [destinationID])).rows,
    ).toEqual([]);
    expect(
      (await database.query('SELECT 1 FROM dbos.operation_outputs WHERE workflow_uuid=$1', [workflowID])).rows,
    ).toEqual([]);
    expect(
      (await database.query('SELECT 1 FROM dbos.workflow_output WHERE workflow_uuid=$1', [workflowID])).rows,
    ).toEqual([]);
    await client.deleteWorkflows([workflowID], false);
    runtime.child.kill('SIGTERM');
    await runtime.finish();
    expect(await readSdkWorkflowRetirement(workflowID, client)).toEqual(receipt);
    await expect(client.enqueue(options(workflowID), workflowID, destinationID)).rejects.toThrow('permanently retired');
  } finally {
    runtime.child.kill();
  }
}, 120_000);

const fundedClient = async () => {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  const sdk = await DBOSClient.create({
    systemDatabaseUrl: databaseUrl,
    systemDatabasePool: pool,
  });
  return { pool, sdk };
};

function chargedReserve() {
  const charged: unknown[] = [];
  return {
    charged,
    async reserve(cost: (typeof SDK_RETIREMENT_DISPATCH)[keyof typeof SDK_RETIREMENT_DISPATCH]) {
      charged.push(cost);
    },
  };
}

test('bounded retirement refuses persistent connection failure without unfunded retry', async () => {
  expect(supportsBoundedSdkRetirement(client)).toBe(true);
  const workflowID = id();
  await client.enqueue(options(workflowID), workflowID);
  const { pool, sdk } = await fundedClient();
  const restore = failConnect(pool, 'always');
  const accounting = chargedReserve();
  const started = Date.now();
  try {
    const failure: unknown = await invokeSdkWorkflowRetirement(
      workflowID,
      { deadline: Date.now() + 2_000, maxAttempts: 3, reserve: accounting.reserve },
      sdk,
    ).then(() => null, (error) => error);
    expect(failure).toBeInstanceOf(WorkflowRetirementBudgetError);
    if (!(failure instanceof WorkflowRetirementBudgetError)) throw new Error('Missing bounded retirement refusal');
    expect(failure.attempts).toBe(3);
    expect(failure.failedWork.filter((item) => item.dispatch === 'connect')).toHaveLength(3);
    expect(failure.failedWork.every((item) => item.dispatch === 'connect' || item.dispatch === 'backoff')).toBe(true);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(accounting.charged.filter((cost) => cost === SDK_RETIREMENT_DISPATCH.connect)).toHaveLength(3);
    expect(await readSdkWorkflowRetirement(workflowID, client)).toBeNull();
  } finally {
    restore();
    await sdk.destroy();
    await pool.end();
  }
}, 30_000);

test('bounded retirement lock wait expires with the caller deadline', async () => {
  const workflowID = id();
  await client.enqueue(options(workflowID), workflowID);
  const writer = await database.connect();
  const { pool, sdk } = await fundedClient();
  const accounting = chargedReserve();
  const started = Date.now();
  try {
    await writer.query('BEGIN');
    await writer.query(family[2][3], [workflowID]);
    await expect(
      invokeSdkWorkflowRetirement(
        workflowID,
        { deadline: Date.now() + 400, maxAttempts: 1, reserve: accounting.reserve },
        sdk,
      ),
    ).rejects.toBeInstanceOf(WorkflowRetirementBudgetError);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(accounting.charged).toContain(SDK_RETIREMENT_DISPATCH.retire);
    expect(await readSdkWorkflowRetirement(workflowID, client)).toBeNull();
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
    await sdk.destroy();
    await pool.end();
  }
}, 30_000);

test('bounded retirement recovers after transient connection failure and keeps failed work', async () => {
  const workflowID = id();
  await client.enqueue(options(workflowID), workflowID);
  const { pool, sdk } = await fundedClient();
  const restore = failConnect(pool, 2);
  const accounting = chargedReserve();
  try {
    const outcome = await invokeSdkWorkflowRetirement(
      workflowID,
      { deadline: Date.now() + 5_000, maxAttempts: 3, reserve: accounting.reserve },
      sdk,
    );
    expect(outcome.attempts).toBe(3);
    expect(outcome.failedWork.filter((item) => item.dispatch === 'connect')).toEqual([
      { attempt: 1, dispatch: 'connect' },
      { attempt: 2, dispatch: 'connect' },
    ]);
    expect(outcome.fence.workflowID).toBe(workflowID);
    expect(outcome.fence.generation).toBe('2');
    expect(await readSdkWorkflowRetirement(workflowID, client)).toEqual(outcome.fence);
    expect(
      await invokeSdkWorkflowRetirement(
        workflowID,
        {
          deadline: Date.now() + 5_000,
          maxAttempts: 1,
          reserve: async () => {},
        },
        sdk,
      ),
    ).toMatchObject({ fence: outcome.fence, attempts: 1, failedWork: [] });
    expect(accounting.charged.filter((cost) => cost === SDK_RETIREMENT_DISPATCH.connect).length).toBeGreaterThanOrEqual(
      3,
    );
  } finally {
    restore();
    await sdk.destroy();
    await pool.end();
  }
}, 30_000);

test('bounded retirement stops at the funded attempt ceiling', async () => {
  const workflowID = id();
  await client.enqueue(options(workflowID), workflowID);
  const { pool, sdk } = await fundedClient();
  const restore = failConnect(pool, 'always');
  let reserved = 0;
  try {
    await expect(
      invokeSdkWorkflowRetirement(
        workflowID,
        {
          deadline: Date.now() + 5_000,
          maxAttempts: 2,
          reserve: async () => {
            reserved += 1;
          },
        },
        sdk,
      ),
    ).rejects.toMatchObject({ name: 'WorkflowRetirementBudgetError', attempts: 2 });
    expect(reserved).toBeLessThanOrEqual(4);
    expect(await readSdkWorkflowRetirement(workflowID, client)).toBeNull();
  } finally {
    restore();
    await sdk.destroy();
    await pool.end();
  }
}, 30_000);

test('lost retirement COMMIT converges on a later funded invocation without reopening writers', async () => {
  const workflowID = id();
  await client.enqueue(options(workflowID), workflowID);
  const oldClient = await DBOSClient.create({ systemDatabaseUrl: databaseUrl });
  const { pool, sdk } = await fundedClient();
  const restore = loseCommitOnce(pool);
  try {
    await expect(
      invokeSdkWorkflowRetirement(
        workflowID,
        { deadline: Date.now() + 5_000, maxAttempts: 1, reserve: async () => {} },
        sdk,
      ),
    ).rejects.toBeInstanceOf(WorkflowRetirementBudgetError);
    const receipt = await readSdkWorkflowRetirement(workflowID, oldClient);
    if (receipt === null) throw new Error('lost COMMIT must leave a permanent native closure');
    expect(receipt).toMatchObject({ workflowID, generation: '2' });
    const outcome = await invokeSdkWorkflowRetirement(
      workflowID,
      { deadline: Date.now() + 5_000, maxAttempts: 1, reserve: async () => {} },
      sdk,
    );
    expect(outcome.fence).toEqual(receipt);
    expect(outcome.failedWork).toEqual([]);
    await expect(oldClient.enqueue(options(workflowID), workflowID)).rejects.toThrow('permanently retired');
    expect(await oldClient.getWorkflowWriterFence(workflowID)).toEqual(receipt);
    await client.deleteWorkflows([workflowID], false);
    expect(await readSdkWorkflowRetirement(workflowID, oldClient)).toEqual(receipt);
  } finally {
    restore();
    await oldClient.destroy();
    await sdk.destroy();
    await pool.end();
  }
}, 30_000);
