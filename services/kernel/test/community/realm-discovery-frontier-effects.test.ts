import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import {
  createRealmDiscoveryFrontierEffect,
  type RealmDiscoveryFrontier,
} from '../../src/community/realm-discovery-frontier.ts';
import {
  REALM_DISCOVERY_INVALIDATED,
  type RealmDiscoveryInvalidation,
} from '../../src/community/realm-discovery-events.ts';
import { launchWork, registerEffects, relayEffects, shutdownWork } from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { BATCH_ENVELOPES, type CloudEvent } from '../../src/events/log.ts';
import { newId, partitionOf } from '../../src/route/route.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const pool = new Pool({ connectionString: databaseUrl, max: 4 });
configureTestReceiptKeys(pool);
const continued: RealmDiscoveryFrontier[] = [];
const owner = createRealmDiscoveryFrontierEffect(pool, async (key) => void continued.push(key));
const effects = registerEffects([owner], pool);
beforeAll(async () => launchWork({ databaseUrl }));
afterAll(async () => {
  await shutdownWork();
  await pool.end();
});

type Target = RealmDiscoveryInvalidation['target'];

async function append(route: number, targets: Target[]) {
  const partition = partitionOf(route);
  const rows = targets.map((target, i): RealmDiscoveryInvalidation => ({
    target,
    origin: {
      partition,
      epoch: 1,
      position: String(i + 1),
      eventId: crypto.randomUUID(),
      resourceId: 'id' in target ? target.id : null,
      type: 'com.rezics.community.native-heads.observed.v1',
    },
    revisionId: null,
    nativeVersion: null,
  }));
  const result = await pool.query(
    `WITH home AS (
       UPDATE core.partition SET position=$2 WHERE partition_no=$1 AND position=0 RETURNING partition_no, epoch
     )
     INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
     SELECT home.partition_no, ordinal, 0, 1, home.epoch, gen_random_uuid(), $3,
       CASE WHEN payload->'target'->>'kind'='realm' THEN payload->'target'->>'id' END, payload
       FROM home, jsonb_array_elements($4::jsonb) WITH ORDINALITY AS event(payload,ordinal)`,
    [partition, targets.length, REALM_DISCOVERY_INVALIDATED, JSON.stringify(rows)],
  );
  expect(result.rowCount).toBe(targets.length);
  return partition;
}

async function drain(partition: number, total: number) {
  const until = Date.now() + 30_000;
  for (;;) {
    const [counts] = (
      await pool.query<{ retained: number; completed: number; jobs: number; successful: number }>(
        `SELECT count(*)::int AS retained, count(*) FILTER (WHERE c.state='completed')::int AS completed,
               count(w.workflow_uuid)::int AS jobs, count(*) FILTER (WHERE w.status='SUCCESS')::int AS successful
           FROM core.history_event_consumer c LEFT JOIN dbos.workflow_status w ON w.workflow_uuid=c.workflow_id
          WHERE c.partition_no=$1 AND c.consumer=$2`,
        [partition, owner.name],
      )
    ).rows;
    if (counts?.completed === total && counts.successful === counts.jobs) return counts;
    if (Date.now() >= until) throw new Error(`Unsettled Realm effects ${JSON.stringify(counts)}`);
    await Bun.sleep(10);
  }
}

test('direct Realm wakes retain every consumer disposition without opening any dependency frontier', async () => {
  const route = 2304;
  const count = 2 * BATCH_ENVELOPES;
  const partition = await append(
    route,
    Array.from({ length: count }, () => ({ kind: 'realm', id: newId(route) })),
  );
  // A process can stop after admitting an earlier delivery and before dispatch.
  const source = { partition, epoch: 1, position: 1n, events: [] };
  await pool.query(
    `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
       VALUES ($1,1,0,$2,$3)`,
    [partition, owner.name, effectWorkflowId(source, 0, owner.name)],
  );
  const start = performance.now();
  const cpu = process.cpuUsage();
  for (let index = 1; index <= 2; index++) {
    expect(await relayEffects(pool, effects, partition)).toEqual({
      status: 'read',
      envelopes: BATCH_ENVELOPES,
      position: BigInt(index * BATCH_ENVELOPES),
    });
  }
  const dispatchedMs = performance.now() - start;
  const counts = await drain(partition, count);
  const elapsed = process.cpuUsage(cpu);
  console.info(
    'character-frontiers',
    JSON.stringify({
      ...counts,
      dispatchedMs,
      elapsedMs: performance.now() - start,
      appCpuMs: (elapsed.user + elapsed.system) / 1000,
    }),
  );
  expect(counts).toEqual({ retained: count, completed: count, jobs: 0, successful: 0 });
  expect(continued).toHaveLength(0);
  expect(
    (await pool.query('SELECT obligation FROM community.realm_discovery_frontier WHERE partition_no=$1', [partition]))
      .rows,
  ).toEqual([]);
}, 60_000);

test('scope invalidations still open and enqueue each dependency after adjacent direct wakes and checkpoint replay', async () => {
  const route = 2352;
  const direct: Target = { kind: 'realm', id: newId(route) };
  const scopes: Target[] = [
    { kind: 'context', id: newId(route) },
    { kind: 'media', id: newId(route) },
    { kind: 'source-fence', route, source: 'forum', externalId: 'character', fieldGroup: 'facts' },
    { kind: 'exposure', group: 'public' },
  ];
  const partition = await append(route, [direct, ...scopes, direct]);
  const count = scopes.length + 2;
  const initial = continued.length;
  const dispatch = effects.enqueue;
  const interrupt = new Error('lost checkpoint acknowledgement');
  try {
    effects.enqueue = async (envelopes) => {
      await dispatch(envelopes);
      throw interrupt;
    };
    await expect(relayEffects(pool, effects, partition)).rejects.toBe(interrupt);
  } finally {
    effects.enqueue = dispatch;
  }
  expect(await relayEffects(pool, effects, partition)).toEqual({
    status: 'read',
    envelopes: count,
    position: BigInt(count),
  });
  expect(await drain(partition, count)).toEqual({
    retained: count,
    completed: count,
    jobs: scopes.length,
    successful: scopes.length,
  });
  const rows = (
    await pool.query<{ obligation: string; target: Target }>(
      `SELECT obligation, invalidation->'target' AS target FROM community.realm_discovery_frontier WHERE partition_no=$1`,
      [partition],
    )
  ).rows;
  expect(rows).toHaveLength(scopes.length);
  expect(rows.map(({ target }) => target)).toEqual(expect.arrayContaining(scopes));
  expect(continued.slice(initial)).toHaveLength(scopes.length);
  expect(continued.slice(initial)).toEqual(
    expect.arrayContaining(rows.map(({ obligation }) => ({ partition, obligation }))),
  );
}, 60_000);

test('a queued direct delivery still acknowledges its receipt and malformed invalidations never qualify', async () => {
  const route = 2400;
  const id = newId(route);
  const partition = await append(route, [{ kind: 'realm', id }]);
  const {
    rows: [row],
  } = await pool.query<{ id: string; data: RealmDiscoveryInvalidation; recorded_at: Date }>(
    'SELECT id,data,recorded_at FROM core.outbox WHERE partition_no=$1 AND position=1 AND event_seq=0',
    [partition],
  );
  const event: CloudEvent = {
    specversion: '1.0',
    id: row!.id,
    source: `urn:rezics:log:${partition}.1`,
    type: REALM_DISCOVERY_INVALIDATED,
    time: row!.recorded_at.toISOString(),
    datacontenttype: 'application/json',
    sequence: '0000000000000000001',
    subject: id,
    data: row!.data,
  };
  const malformed = { ...event, data: { target: { kind: 'realm', id } } };
  expect(owner.isNoop?.(malformed)).toBe(false);
  await expect(owner.run(malformed)).rejects.toThrow('Invalid Realm scope obligation');
  const workflowID = effectWorkflowId({ partition, epoch: 1, position: 1n, events: [event] }, 0, owner.name);
  await pool.query(
    `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
       VALUES ($1,1,0,$2,$3)`,
    [partition, owner.name, workflowID],
  );
  const client = await createWorkClient(databaseUrl!);
  try {
    await client.enqueue(
      {
        workflowName: 'effect',
        queueName: 'effects',
        queuePartitionKey: `${owner.name}:${partition}`,
        workflowID,
        workflowIDReusePolicy: 'return-existing',
      },
      owner.name,
      event,
    );
    await client.retrieveWorkflow(workflowID).getResult({ pollingIntervalMs: 10 });
    expect(await drain(partition, 1)).toEqual({ retained: 1, completed: 1, jobs: 1, successful: 1 });
  } finally {
    await client.close();
  }
}, 60_000);
