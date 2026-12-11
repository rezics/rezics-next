import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import {
  createRealmDiscoveryFrontierEffect,
  type RealmDiscoveryFrontier,
} from '../../src/community/realm-discovery-frontier.ts';
import {
  REALM_DISCOVERY_INVALIDATED,
  type RealmDiscoveryInvalidation,
} from '../../src/community/realm-discovery-events.ts';
import { effectWorkflowId, launchWork, registerEffects, relayEffects, shutdownWork } from '../../src/events/effects.ts';
import { BATCH_ENVELOPES } from '../../src/events/log.ts';
import { newId, partitionOf } from '../../src/route/route.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const pool = new Pool({ connectionString: databaseUrl, max: 4 });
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
  expect(counts.retained).toBe(count);
  expect(continued).toHaveLength(0);
  expect(
    (await pool.query('SELECT obligation FROM community.realm_discovery_frontier WHERE partition_no=$1', [partition]))
      .rows,
  ).toEqual([]);
}, 60_000);
