import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { createPool } from '../../src/database/pool.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { admitImportsErasure, importsWorkModule } from '../../src/imports/erasure.ts';
import { IMPORTS_HISTORY_FAMILY_SOURCES } from '../../src/imports/erasure-history.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import {
  advanceHistoryFamilyCoverage,
  installHistoryFamilyDefinitions,
} from '../../src/history/adapters/family-coverage.ts';
import { HistoryRegistry } from '../../src/history/contract/index.ts';
import { PARTITIONS, partitionOf, routeOf } from '../../src/route/route.ts';
import { KERNEL_WORK_MODULES } from '../support/default-work-modules.ts';
import { nativeFixture } from '../access/native-account-bindings-fixture.ts';
import { deletePersona, drainEffects } from '../support/account-deletion.ts';
import { createPersonas, type Persona } from '../support/personas.ts';
import { testKernel } from '../support/test-kernel.ts';

const databaseUrl = process.env.DATABASE_URL!;
const pool = createPool(databaseUrl);
let auth: Awaited<ReturnType<typeof nativeFixture>>;
let person: Persona;
let runtime: ReturnType<typeof Bun.spawn>;
let workerOutput = '';
let workerRead: Promise<void>;
let workerErrors: Promise<string>;
beforeAll(async () => {
  auth = await nativeFixture(pool);
  const service = auth.host.service;
  const kernel = testKernel({
    pool,
    auth: { ...service.verifier, fetch: (url, init) => service.handler(new Request(url, init)) },
    writeRate: createWriteRateLimiter({
      secret: 'imports-erasure-native-write-secret',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 100000, seconds: 86400 } } }),
    }),
  });
  const personas = await createPersonas(kernel, { version: 1, pool, auth });
  person = personas.alice;
}, 360_000);

async function startImportsWorker() {
  runtime = Bun.spawn([process.execPath, `${import.meta.dir}/erasure-participant-worker.ts`], {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      KERNEL_WORKER_POOL_SIZE: '20',
      KERNEL_EXECUTOR_ID: `imports-erasure-${crypto.randomUUID()}`,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (!(runtime.stdout instanceof ReadableStream) || !(runtime.stderr instanceof ReadableStream))
    throw new Error('Imports worker streams are unavailable');
  const stdout = runtime.stdout;
  const stderr = runtime.stderr;
  workerRead = (async () => {
    for await (const chunk of stdout) workerOutput += new TextDecoder().decode(chunk);
  })();
  workerErrors = new Response(stderr).text();
  const deadline = Date.now() + 30_000;
  while (!workerOutput.includes('imports-worker-ready') && Date.now() < deadline && runtime.exitCode === null)
    await Bun.sleep(10);
  expect(workerOutput).toContain('imports-worker-ready');
}

afterAll(async () => {
  try {
    if (runtime) {
      runtime.kill('SIGTERM');
      await runtime.exited;
      await workerRead;
      expect(await workerErrors).toBe('');
    }
  } finally {
    try {
      await auth?.close();
    } finally {
      await pool.end();
    }
  }
});

test('native Imports transfer waits for the original installation cut and preserves the same ACK on redelivery', async () => {
  expect(KERNEL_WORK_MODULES.filter((module) => module === importsWorkModule)).toHaveLength(1);
  const deletion = await deletePersona({ version: 1, pool, auth }, person);
  const route = routeOf(person.accountId)!;
  const partition = partitionOf(route);
  const before = await readErasureStatus(pool, person.accountId);
  expect(before?.participants.imports?.outcome).toBe('pending');
  expect(before?.completedAt).toBeNull();

  const eventRows = await pool.query<{
    id: string;
    type: string;
    subject: string;
    data: { accountId: string };
    epoch: number;
    position: string;
    event_seq: number;
  }>(
    `SELECT e.id,e.type,e.subject,e.data,e.epoch,e.position::text,e.event_seq FROM core.outbox e
     WHERE e.partition_no=$1 AND e.type='com.rezics.access.account-tombstoned.v1'
       AND e.subject=$2 ORDER BY e.position DESC LIMIT 1`,
    [partition, person.accountId],
  );
  expect(eventRows.rows).toHaveLength(1);
  expect(eventRows.rows[0]).toMatchObject({
    type: 'com.rezics.access.account-tombstoned.v1',
    subject: person.accountId,
    data: { accountId: person.accountId },
  });

  await startImportsWorker();
  await drainEffects(pool, partition);
  const point = eventRows.rows[0]!;
  const envelope = await readCommittedProjectionEnvelope(
    pool,
    { partition, epoch: point.epoch, position: BigInt(point.position) },
    64,
  );
  if (!envelope) throw new Error('Original account envelope unavailable');
  const event = envelope.events[point.event_seq]!;
  const workflow = effectWorkflowId(envelope, point.event_seq, 'imports_erasure');
  const delivery = await pool.query(
    `SELECT c.state,c.workflow_id,w.workflow_uuid FROM core.history_event_consumer c
      LEFT JOIN dbos.workflow_status w ON w.workflow_uuid=c.workflow_id
      WHERE c.partition_no=$1 AND c.position=$2 AND c.event_seq=$3 AND c.consumer='imports_erasure'`,
    [partition, point.position, point.event_seq],
  );
  expect(delivery.rows).toEqual([{ state: 'transferred', workflow_id: workflow, workflow_uuid: null }]);
  expect((await readErasureStatus(pool, person.accountId))?.participants.imports?.outcome).toBe('pending');
  await expect(admitImportsErasure(pool, { ...event, id: Bun.randomUUIDv7() })).rejects.toThrow(
    'original native deletion',
  );

  const registry = new HistoryRegistry();
  registry.registerCoverage('imports', ['command-receipt/v1', 'outbox-event/v1', 'durable-work/v1']);
  registry.registerFamilySources('imports', 1, IMPORTS_HISTORY_FAMILY_SOURCES);
  registry.seal();
  await pool.query(
    `INSERT INTO core.history_registry(singleton,digest,gaps) VALUES(true,$1,$2)
     ON CONFLICT(singleton) DO UPDATE SET digest=EXCLUDED.digest,gaps=EXCLUDED.gaps`,
    [registry.digest(), JSON.stringify(registry.gaps())],
  );
  await installHistoryFamilyDefinitions(pool, registry);
  await admitImportsErasure(pool, event);
  const key = [route, person.accountId];
  const root = (
    await pool.query<{ at: string; version: number }>(
      'SELECT at::text,version FROM access.erasure WHERE route=$1 AND account_id=$2',
      key,
    )
  ).rows[0]!;
  const barrier = { accountRoute: route, accountId: person.accountId, ...root };
  expect((await advanceHistoryFamilyCoverage({ pool }, barrier, 'imports')).state).toBe('pending');
  expect((await readErasureStatus(pool, person.accountId))?.participants.imports?.outcome).toBe('pending');

  // The test installation starts without any legacy deliveries. The only
  // Imports subscriber transferred the real event without starting an SDK copy.
  await pool.query(
    `INSERT INTO core.history_seal(partition_no,account_route,account_id,barrier_id,phase)
     SELECT p.partition_no,e.route,e.account_id,e.account_id,'sealed' FROM core.partition p,access.erasure e
     WHERE e.route=$1 AND e.account_id=$2 AND p.write_state='active' AND p.moved_to IS NULL
     ON CONFLICT(partition_no,account_route,account_id) DO UPDATE SET barrier_id=$2,phase='sealed'`,
    key,
  );
  const enrolled = await pool.query(
    `INSERT INTO core.history_family_enrollment(family,account_route,account_id,partition_no,artifact_type,
      producer,producer_version,definition_digest,barrier_version,barrier_at,partition_epoch,source_cut)
     SELECT d.family,e.route,e.account_id,p.partition_no,s."artifactType",s.producer,s.version,
       d.digest,e.version,e.at::text,p.epoch,int8send(p.position)
     FROM core.history_family_definition d,core.partition p,access.erasure e,
       LATERAL jsonb_to_recordset(d.sources) AS s("artifactType" text,producer text,version integer)
     WHERE d.family='imports' AND e.route=$1 AND e.account_id=$2
       AND NOT EXISTS(SELECT FROM dbos.workflow_status WHERE workflow_uuid=$3)
       AND EXISTS(SELECT FROM core.history_event_consumer WHERE workflow_id=$3 AND state='transferred')`,
    [...key, workflow],
  );
  expect(enrolled.rowCount).toBe(PARTITIONS);
  for (let n = 0; n < PARTITIONS * 2 + 4; n++) {
    const advanced = await advanceHistoryFamilyCoverage({ pool }, barrier, 'imports');
    if (advanced.state === 'more') continue;
    expect(advanced).toEqual({ state: 'complete' });
    break;
  }
  const acknowledgement = async () =>
    (
      await pool.query(
        `SELECT outcome,retained,xmin::text FROM access.erasure_acknowledgement
       WHERE route=$1 AND account_id=$2 AND participant='imports'`,
        key,
      )
    ).rows;
  const until = Date.now() + 30_000;
  while ((await acknowledgement()).length === 0 && Date.now() < until) await Bun.sleep(25);
  const first = await acknowledgement();
  expect(first).toEqual([{ outcome: 'none', retained: [], xmin: expect.any(String) }]);
  await admitImportsErasure(pool, event);
  expect(await acknowledgement()).toEqual(first);
  expect(deletion.accountId).toBe(person.accountId);
}, 540_000);
