import { afterAll, beforeAll, expect, test } from 'bun:test';
import pg from 'pg';
import { ConfigError } from '../../src/commerce/config.ts';
import {
  readWorkflowRetentionConfig,
  runWorkflowRetentionSweep,
  WORKFLOW_RETENTION_BATCH_STEP,
  WORKFLOW_RETENTION_START_STEP,
  WORKFLOW_RETENTION_WORKFLOW,
  type WorkflowRetentionSdk,
  type WorkflowRetentionStart,
} from '../../src/work/retention.ts';
import { createWorkClient, enqueueWorkIntent } from '../../src/work/client.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import {
  createWorkflowRetentionSelector,
  readWorkflowRetentionFences,
  readWorkflowRetentionOwned,
} from '../../src/work/retention-selector.ts';
import { emptyWorkflowRetentionInventory, retentionCompleteBatchWork } from '../../src/work/core/index.ts';
import { readSdkWorkflowRetirement, retireSdkWorkflowWriters } from '../../src/work/sdk-retirement-fence.ts';
import {
  expectedRetentionInventory,
  insertRetentionPayload,
  MIXED_MAX_RETENTION_PAYLOAD,
  RETENTION_OWNED_TABLES,
} from './support/retention-fixture.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

const database = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const client = await createWorkClient(databaseUrl, database);
const select = createWorkflowRetentionSelector(database);
const owned = new Set<string>();

beforeAll(async () => {
  await database.query('SELECT 1');
});

afterAll(async () => {
  if (owned.size > 0) {
    await client.deleteWorkflows([...owned], false);
  }
  await client.close();
  await database.end();
});

function id(label: string): string {
  const value = `retention-test:${label}:${crypto.randomUUID()}`;
  owned.add(value);
  return value;
}

test('transactional work preserves installed partition, deduplication, priority and delay controls', async () => {
  await client.registerQueue('import', WORK_QUEUES.import);
  const workflowId = id('native-controls');
  const tx = await database.connect();
  try {
    await tx.query('BEGIN');
    await enqueueWorkIntent(client, tx, {
      queue: 'import',
      workflowName: 'retention.test.workflow',
      workflowId,
      input: { accounts: [] },
      queuePartitionKey: 'source-a',
      deduplicationID: workflowId,
      priority: 7,
      delaySeconds: 60,
    });
    await tx.query('COMMIT');
  } finally {
    await tx.query('ROLLBACK');
    tx.release();
  }
  expect(await client.getWorkflow(workflowId)).toMatchObject({
    status: 'DELAYED',
    queuePartitionKey: 'source-a',
    priority: 7,
  });
  expect((await client.listQueues()).find((queue) => queue.name === 'import')?.partitionConcurrency).toBe(1);
  const stored = await database.query(
    'SELECT deduplication_id, delay_until_epoch_ms FROM dbos.workflow_status WHERE workflow_uuid=$1',
    [workflowId],
  );
  expect(stored.rows[0].deduplication_id).toBe(workflowId);
  expect(Number(stored.rows[0].delay_until_epoch_ms)).toBeGreaterThan(Date.now());
});

async function enqueue(workflowID: string, delaySeconds?: number): Promise<void> {
  await client.enqueue(
    {
      workflowID,
      workflowName: 'retention.test.workflow',
      queueName: 'workflows',
      ...(delaySeconds === undefined ? {} : { delaySeconds }),
    },
    workflowID,
  );
}

async function setTerminal(workflowID: string, status: string, completedAt: number | null): Promise<void> {
  await database.query(
    `UPDATE dbos.workflow_status
     SET status = $2, completed_at = $3,
         created_at = CASE WHEN $3::bigint IS NULL THEN created_at ELSE $3::bigint - 1 END,
         queue_name = NULL, updated_at = $4
     WHERE workflow_uuid = $1`,
    [workflowID, status, completedAt, completedAt ?? Date.now()],
  );
}

test('the retention period defaults to 30 days and accepts only whole numbers from 7 through 365', () => {
  expect(readWorkflowRetentionConfig({})).toEqual({ retentionDays: 30 });
  expect(readWorkflowRetentionConfig({ KERNEL_WORKFLOW_RETENTION_DAYS: '7' })).toEqual({ retentionDays: 7 });
  expect(readWorkflowRetentionConfig({ KERNEL_WORKFLOW_RETENTION_DAYS: '365' })).toEqual({ retentionDays: 365 });
  expect(readWorkflowRetentionConfig({ KERNEL_WORKFLOW_RETENTION_DAYS: '030' })).toEqual({ retentionDays: 30 });

  for (const value of ['', '6', '366', '7.0', '1e2', ' 30', '30 ', '-1', 'NaN']) {
    expect(() => readWorkflowRetentionConfig({ KERNEL_WORKFLOW_RETENTION_DAYS: value })).toThrow(ConfigError);
    expect(() => readWorkflowRetentionConfig({ KERNEL_WORKFLOW_RETENTION_DAYS: value })).toThrow(
      'KERNEL_WORKFLOW_RETENTION_DAYS',
    );
  }
});

for (const lostResult of [false, true]) {
  test(`the retention sweep deletes terminal workflows completed before the cutoff with every DBOS row they own${lostResult ? ' after a lost deletion result' : ''}`, async () => {
    const old = Date.now() - 60 * 24 * 60 * 60 * 1000;
    const terminal = [
      ['success', 'SUCCESS'],
      ['error', 'ERROR'],
      ['cancelled', 'CANCELLED'],
      ['exhausted', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'],
    ] as const;
    const workflowIDs: string[] = [];
    for (const [label, status] of terminal) {
      const workflowID = id(label);
      workflowIDs.push(workflowID);
      await enqueue(workflowID);
      await setTerminal(workflowID, status, old);
      await insertRetentionPayload(database, [workflowID], MIXED_MAX_RETENTION_PAYLOAD, 1024);
    }

    for (const [index, workflowID] of workflowIDs.entries()) {
      expect(await client.getWorkflow(workflowID)).toMatchObject({
        status: terminal[index]![1],
        completedAt: old,
      });
    }
    const before = await readWorkflowRetentionOwned(database, workflowIDs);
    expect(before.rows).toEqual(expectedRetentionInventory(workflowIDs.length, MIXED_MAX_RETENTION_PAYLOAD));
    for (const { table } of RETENTION_OWNED_TABLES) expect(before.bytes[table], table).toBeGreaterThan(0);
    expect(before.fences).toBe(0);
    const derived = retentionCompleteBatchWork(workflowIDs.length, before.rows, before.bytes, before.fences);
    expect(derived.cascadeRows).toBeGreaterThan(workflowIDs.length);
    expect(derived.nestedFkStatements).toBe(4);
    expect(derived.payloadBytes).toBeGreaterThan(0);
    expect(derived.commitStatements).toBe(1);
    expect(derived.rollbackStatements).toBe(0);
    expect(derived.backgroundStatements).toBe(0);
    expect(derived.exactIdDeletes).toBe(4);
    if (lostResult) {
      const sdk: WorkflowRetentionSdk = {
        async deleteWorkflows(ids, deleteChildren) {
          expect(deleteChildren).toBe(false);
          expect([...ids].sort()).toEqual([...workflowIDs].sort());
          await client.deleteWorkflows(ids, deleteChildren);
          throw new Error('lost deletion result');
        },
      };
      await expect(runWorkflowRetentionSweep(30, sdk, new Date(), (batch) => batch(), select)).rejects.toThrow(
        'lost deletion result',
      );
    } else {
      expect(await runWorkflowRetentionSweep(30, client, new Date(), (batch) => batch(), select)).toBe(
        workflowIDs.length,
      );
    }

    const after = await readWorkflowRetentionOwned(database, workflowIDs);
    expect(after.rows).toEqual(emptyWorkflowRetentionInventory());
    expect(after.bytes).toEqual(emptyWorkflowRetentionInventory());
    expect(after.fences).toBe(0);
    for (const workflowID of workflowIDs) {
      for (const { table, key } of RETENTION_OWNED_TABLES) {
        const result = await database.query(`SELECT 1 FROM dbos.${table} WHERE ${key} = $1 LIMIT 1`, [workflowID]);
        expect(result.rowCount, `${table} still owns a row for ${workflowID}`).toBe(0);
      }
    }
    expect(await runWorkflowRetentionSweep(30, client, new Date(), (batch) => batch(), select)).toBe(0);
    expect(await runWorkflowRetentionSweep(30, client, new Date(), (batch) => batch(), select)).toBe(0);
  });
}

test('cancellation precedes writer closure and retention deletes only its terminal execution', async () => {
  const workflowID = id('cancel-before-close');
  const child = id('retained-child');
  const foreign = id('foreign-application');
  for (const value of [workflowID, child, foreign]) await enqueue(value);
  await database.query('UPDATE dbos.workflow_status SET parent_workflow_id = $1 WHERE workflow_uuid = $2', [
    workflowID,
    child,
  ]);
  const old = Date.now() - 60 * 24 * 60 * 60 * 1000;
  await setTerminal(foreign, 'SUCCESS', old);
  await database.query('UPDATE dbos.workflow_status SET application_name = $2 WHERE workflow_uuid = $1', [
    foreign,
    'retention.foreign.fixture',
  ]);

  await client.cancelWorkflow(workflowID);
  expect((await client.getWorkflow(workflowID))?.status).toBe('CANCELLED');
  expect(await readSdkWorkflowRetirement(workflowID, client)).toBeNull();
  expect(
    (await database.query('SELECT 1 FROM dbos.workflow_input WHERE workflow_uuid = $1', [workflowID])).rowCount,
  ).toBe(1);
  await setTerminal(workflowID, 'CANCELLED', old);

  const closure = await retireSdkWorkflowWriters(workflowID, client);
  expect((await client.getWorkflow(workflowID))?.status).toBe('CANCELLED');
  expect(
    (await database.query('SELECT 1 FROM dbos.workflow_input WHERE workflow_uuid = $1', [workflowID])).rowCount,
  ).toBe(1);
  expect(await runWorkflowRetentionSweep(30, client, new Date(), (batch) => batch(), select)).toBe(1);
  expect(await client.getWorkflow(workflowID)).toBeUndefined();
  expect(
    (await database.query('SELECT 1 FROM dbos.workflow_input WHERE workflow_uuid = $1', [workflowID])).rowCount,
  ).toBe(0);
  expect(await readSdkWorkflowRetirement(workflowID, client)).toEqual(closure);
  expect(await readWorkflowRetentionFences(database, [workflowID])).toBe(1);
  for (const value of [child, foreign]) {
    expect(await client.getWorkflow(value)).toBeDefined();
    expect((await database.query('SELECT 1 FROM dbos.workflow_input WHERE workflow_uuid = $1', [value])).rowCount).toBe(
      1,
    );
  }
  expect((await client.getWorkflow(child))?.status).toBe('ENQUEUED');
});

test('the retention sweep keeps pending, enqueued, delayed and recently completed workflows', async () => {
  const now = Date.now();
  const cutoff = now - 30 * 24 * 60 * 60 * 1000;
  const pending = id('pending');
  const enqueued = id('enqueued');
  const delayed = id('delayed');
  const recent = id('recent');
  const onCutoff = id('on-cutoff');
  const noCompletedAt = id('missing-completion');

  await enqueue(pending);
  await enqueue(enqueued);
  await enqueue(delayed, 24 * 60 * 60);
  await enqueue(recent);
  await enqueue(onCutoff);
  await enqueue(noCompletedAt);
  await database.query(
    "UPDATE dbos.workflow_status SET status = 'PENDING', queue_name = NULL WHERE workflow_uuid = $1",
    [pending],
  );
  await setTerminal(recent, 'SUCCESS', cutoff + 1000);
  await setTerminal(onCutoff, 'SUCCESS', cutoff);
  await setTerminal(noCompletedAt, 'ERROR', null);
  await database.query('UPDATE dbos.workflow_status SET created_at = $2 WHERE workflow_uuid = $1', [
    recent,
    cutoff - 1000,
  ]);

  await runWorkflowRetentionSweep(30, client, new Date(now), (batch) => batch(), select);

  for (const workflowID of [pending, enqueued, delayed, recent, onCutoff, noCompletedAt]) {
    expect(await client.getWorkflow(workflowID)).toBeDefined();
  }
  expect((await client.getWorkflow(pending))?.status).toBe('PENDING');
  expect((await client.getWorkflow(enqueued))?.status).toBe('ENQUEUED');
  expect((await client.getWorkflow(delayed))?.status).toBe('DELAYED');
  expect(await client.getWorkflow(recent)).toMatchObject({ status: 'SUCCESS', createdAt: cutoff - 1000 });
  expect((await client.getWorkflow(onCutoff))?.completedAt).toBe(cutoff);
  expect((await client.getWorkflow(noCompletedAt))?.completedAt).toBeUndefined();
});

function recoveryWorker(application: string, mode: 'before' | 'after' | 'recover') {
  const child = Bun.spawn([process.execPath, `${import.meta.dir}/support/retention-runtime.ts`, application, mode], {
    env: process.env,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const timeout = setTimeout(() => child.kill('SIGKILL'), 60_000);
  const reader = child.stdout.getReader();
  const errors = new Response(child.stderr).text();
  let output = '';
  return {
    async until(marker: string) {
      while (!output.includes(marker)) {
        const next = await reader.read();
        if (next.done) throw new Error(`Missing ${marker}: ${output}\n${await errors}`);
        output += new TextDecoder().decode(next.value);
      }
      return output;
    },
    async stop() {
      child.kill('SIGKILL');
      await child.exited;
      clearTimeout(timeout);
    },
  };
}

for (const checkpoint of ['before', 'after'] as const) {
  test(`native recovery ${checkpoint} the batch checkpoint keeps the identity, cutoff and independent resources`, async () => {
    const application = `retention-recovery:${crypto.randomUUID()}`;
    const ids = Array.from({ length: 1001 }, (_, i) => `${application}:${String(i).padStart(4, '0')}`);
    const sweep = `${application}:sweep`;
    const child = `${application}:child`;
    const recent = `${application}:recent`;
    const foreign = `${application}:foreign`;
    for (const value of [...ids, sweep, child, recent, foreign]) owned.add(value);
    let worker: ReturnType<typeof recoveryWorker> | undefined;
    await client.registerQueue(application, { applicationName: application });
    try {
      const old = Date.now() - 45 * 86400000;
      await database.query(
        `INSERT INTO dbos.workflow_status
           (workflow_uuid, status, name, authenticated_roles, recovery_attempts,
            created_at, updated_at, completed_at, application_name)
         SELECT value, 'SUCCESS', 'retention.recovery.fixture', '[]', 0, $2::bigint - 1, $2, $2, $3
         FROM unnest($1::text[]) AS value`,
        [ids, old, application],
      );
      await insertRetentionPayload(database, ids);
      for (const value of [child, recent, foreign]) await enqueue(value);
      await setTerminal(recent, 'SUCCESS', Date.now() - 15 * 86400000);
      await setTerminal(foreign, 'SUCCESS', old);
      await database.query('UPDATE dbos.workflow_status SET application_name=$2 WHERE workflow_uuid=ANY($1)', [
        [child, recent],
        application,
      ]);
      await database.query('UPDATE dbos.workflow_status SET parent_workflow_id=$2 WHERE workflow_uuid=$1', [
        child,
        ids[0],
      ]);
      const closure = await retireSdkWorkflowWriters(ids[0]!, client);
      const handle = await client.enqueue({
        workflowID: sweep,
        workflowName: WORKFLOW_RETENTION_WORKFLOW,
        queueName: application,
      });
      await database.query('UPDATE dbos.workflow_status SET application_name=$2 WHERE workflow_uuid=$1', [
        sweep,
        application,
      ]);
      worker = recoveryWorker(application, checkpoint);
      const firstOutput = await worker.until('interrupted');
      expect(firstOutput).toContain('deleted:1000');
      const steps = (await client.listWorkflowSteps(sweep))!;
      const start = steps.find((step) => step.name === WORKFLOW_RETENTION_START_STEP)!.output as WorkflowRetentionStart;
      expect(start.retentionDays).toBe(30);
      expect(start.applicationName).toBe(application);
      const batches = steps.filter((step) => step.name === WORKFLOW_RETENTION_BATCH_STEP);
      expect(batches.map((step) => step.output)).toEqual(checkpoint === 'after' ? [1000] : []);
      await worker.stop();
      worker = recoveryWorker(application, 'recover');
      await worker.until('ready');
      expect(await handle.getResult()).toBe(checkpoint === 'after' ? 1001 : 1);
      const recoveredOutput = await worker.until('deleted:1');
      const cutoffs = [...`${firstOutput}${recoveredOutput}`.matchAll(/selection:([^\s]+)/g)].map((match) => match[1]);
      expect(new Set(cutoffs)).toEqual(new Set([String(start.now - 30 * 86400000)]));
      const applications = [...`${firstOutput}${recoveredOutput}`.matchAll(/application:([^\s]+)/g)].map(
        (match) => match[1],
      );
      expect(new Set(applications)).toEqual(new Set([application]));
      expect((await client.getWorkflow(sweep))?.workflowID).toBe(sweep);
      expect(
        (await client.listWorkflowSteps(sweep))!
          .filter((step) => step.name === WORKFLOW_RETENTION_BATCH_STEP)
          .map((step) => step.output),
      ).toEqual(checkpoint === 'after' ? [1000, 1] : [1]);
      const remaining = await readWorkflowRetentionOwned(database, ids);
      expect(remaining.rows).toEqual(emptyWorkflowRetentionInventory());
      expect(remaining.bytes).toEqual(emptyWorkflowRetentionInventory());
      expect(await readSdkWorkflowRetirement(ids[0]!, client)).toEqual(closure);
      expect(await readWorkflowRetentionFences(database, [ids[0]!])).toBe(1);
      for (const value of [child, recent, foreign]) expect(await client.getWorkflow(value)).toBeDefined();
      expect((await client.getWorkflow(child))?.status).toBe('ENQUEUED');
      const frozenNow = new Date(start.now);
      expect(await runWorkflowRetentionSweep(30, client, frozenNow, (batch) => batch(), select, application)).toBe(0);
      expect(await runWorkflowRetentionSweep(30, client, frozenNow, (batch) => batch(), select, application)).toBe(0);
    } finally {
      await worker?.stop();
      await client.deleteWorkflows([...ids, sweep, child, recent, foreign], false);
      await client.deleteQueue(application);
    }
  }, 180_000);
}
