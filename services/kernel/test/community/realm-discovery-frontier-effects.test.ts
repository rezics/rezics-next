import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import {
  createRealmDiscoveryFrontierEffect,
  realmDiscoveryObligation,
} from '../../src/community/realm-discovery-frontier.ts';
import { nativeCommunityEffect } from '../../src/community/effect-source.ts';
import { advanceCommunityWork } from '../../src/community/worker-pages.ts';
import wake from '../../src/community/worker-wake.sql';
import recoverFrontiers from '../../src/community/worker-recover-frontiers.sql';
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
const owner = createRealmDiscoveryFrontierEffect(pool, async ({ partition, obligation }) => {
  await wake.run(pool, { task: 'frontier', partition_no: partition, locator: obligation });
});
const effects = registerEffects([nativeCommunityEffect(owner)], pool);
const worker = {
  pool,
  clock: () => new Date(),
  deadlineNow: Date.now,
  drain: true,
  effects: new Map([[owner.name, owner]]),
};
beforeAll(async () => launchWork({ databaseUrl }));
afterAll(async () => {
  await shutdownWork();
  await pool.end();
});

type Target = RealmDiscoveryInvalidation['target'];

async function append(route: number, targets: Target[], siblings = false) {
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
       UPDATE core.partition SET position=CASE WHEN $5 THEN 1 ELSE $2::integer END WHERE partition_no=$1 AND position=0 RETURNING partition_no, epoch
     )
     INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
     SELECT home.partition_no, CASE WHEN $5 THEN 1 ELSE ordinal END,
       CASE WHEN $5 THEN ordinal-1 ELSE 0 END, CASE WHEN $5 THEN $2 ELSE 1 END,
       home.epoch, gen_random_uuid(), $3,
       CASE WHEN payload->'target'->>'kind'='realm' THEN payload->'target'->>'id' END, payload
       FROM home, jsonb_array_elements($4::jsonb) WITH ORDINALITY AS event(payload,ordinal)`,
    [partition, targets.length, REALM_DISCOVERY_INVALIDATED, JSON.stringify(rows), siblings],
  );
  expect(result.rowCount).toBe(targets.length);
  return partition;
}

async function receipts(partition: number) {
  const result = await pool.query(
    `SELECT count(*)::int AS retained, count(*) FILTER (WHERE c.state='completed')::int AS completed,
            count(*) FILTER (WHERE c.coordinate_only)::int AS native, count(w.workflow_uuid)::int AS jobs
       FROM core.history_event_consumer c LEFT JOIN dbos.workflow_status w ON w.workflow_uuid=c.workflow_id
      WHERE c.partition_no=$1 AND c.consumer=$2`,
    [partition, owner.name],
  );
  return result.rows[0];
}

async function settle(partition: number, total: number) {
  for (let turn = 0; turn < total * 3 + 2; turn++) {
    if (!(await advanceCommunityWork(worker))) break;
  }
  expect(await receipts(partition)).toEqual({ retained: total, completed: total, native: total, jobs: 0 });
}

test('direct Realm wakes complete only fresh slots and never adopt an earlier open receipt', async () => {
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
  for (let index = 1; index <= 2; index++) {
    expect(await relayEffects(pool, effects, partition)).toEqual({
      status: 'read',
      envelopes: BATCH_ENVELOPES,
      position: BigInt(index * BATCH_ENVELOPES),
    });
  }
  expect(await receipts(partition)).toEqual({ retained: count, completed: count - 1, native: count - 1, jobs: 0 });
  expect(
    (
      await pool.query(
        `SELECT position FROM core.history_event_consumer WHERE partition_no=$1 AND consumer=$2 AND state='open'`,
        [partition, owner.name],
      )
    ).rows,
  ).toEqual([{ position: '1' }]);
  expect((await pool.query('SELECT FROM community.worker_page WHERE partition_no=$1', [partition])).rowCount).toBe(0);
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
  expect(await receipts(partition)).toEqual({ retained: count, completed: 2, native: 2, jobs: 0 });
  expect((await pool.query('SELECT FROM community.effect_delivery WHERE partition_no=$1', [partition])).rowCount).toBe(
    scopes.length,
  );
  await settle(partition, count);
  const rows = (
    await pool.query<{ obligation: string; target: Target }>(
      `SELECT obligation, invalidation->'target' AS target FROM community.realm_discovery_frontier WHERE partition_no=$1`,
      [partition],
    )
  ).rows;
  expect(rows).toHaveLength(scopes.length);
  expect(rows.map(({ target }) => target)).toEqual(expect.arrayContaining(scopes));
  expect((await pool.query('SELECT FROM community.effect_delivery WHERE partition_no=$1', [partition])).rowCount).toBe(
    0,
  );
}, 60_000);

test('a replacement lease replays the same sibling before releasing the next event in the envelope', async () => {
  const route = 2448;
  const targets: Target[] = [
    { kind: 'context', id: newId(route) },
    { kind: 'media', id: newId(route) },
  ];
  const partition = await append(route, targets, true);
  expect(await relayEffects(pool, effects, partition)).toEqual({ status: 'read', envelopes: 1, position: 1n });
  const replacement = crypto.randomUUID();
  const interrupted = {
    ...owner,
    async run(event: CloudEvent) {
      await owner.run(event);
      // Another executor can take over after the command commits but before
      // this turn can acknowledge it. The old lease must release nothing.
      await pool.query(
        `UPDATE community.worker_page SET lease=$3
         WHERE task='effect' AND partition_no=$1 AND locator=$2 AND lease IS NOT NULL`,
        [partition, owner.name, replacement],
      );
    },
  };
  await expect(advanceCommunityWork({ ...worker, effects: new Map([[owner.name, interrupted]]) })).rejects.toThrow(
    'Community worker page failed',
  );
  expect(await receipts(partition)).toEqual({ retained: 2, completed: 0, native: 0, jobs: 0 });
  const obligations = async () =>
    (
      await pool.query(
        `SELECT invalidation->'target' AS target FROM community.realm_discovery_frontier WHERE partition_no=$1`,
        [partition],
      )
    ).rows.map(({ target }) => target);
  expect(await obligations()).toEqual([targets[0]]);
  const queued = await pool.query(
    `UPDATE community.worker_page SET due_at=statement_timestamp()
     WHERE task='effect' AND partition_no=$1 AND locator=$2 AND attempt=0 AND lease=$3`,
    [partition, owner.name, replacement],
  );
  expect(queued.rowCount).toBe(1);
  await settle(partition, 2);
  const stored = await obligations();
  expect(stored).toHaveLength(2);
  expect(stored).toEqual(expect.arrayContaining(targets));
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
  const wrongRealm = { ...event, subject: newId(route) };
  expect(owner.isNoop?.(wrongRealm)).toBe(false);
  await expect(owner.run(wrongRealm)).rejects.toThrow('Invalid Realm wake origin');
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
    expect(await receipts(partition)).toEqual({ retained: 1, completed: 1, native: 0, jobs: 1 });
  } finally {
    await client.close();
  }
}, 60_000);

test('pending frontier recovery passes a full page of blocked obligations without resetting existing work', async () => {
  const client = await pool.connect();
  const partition = 4095;
  const lease = crypto.randomUUID();
  try {
    await client.query('BEGIN');
    const entries = Array.from({ length: 51 }, (_, index) => {
      const invalidation: RealmDiscoveryInvalidation = {
        target: { kind: 'exposure', group: 'public' },
        origin: {
          partition,
          epoch: 1,
          position: String(index + 1),
          eventId: crypto.randomUUID(),
          resourceId: null,
          type: 'com.rezics.access.exposure.closed.v1',
        },
        revisionId: null,
        nativeVersion: null,
      };
      return { obligation: realmDiscoveryObligation(invalidation), invalidation };
    });
    await client.query(
      `INSERT INTO community.realm_discovery_frontier(partition_no,obligation,invalidation)
       SELECT $1,obligation,invalidation FROM jsonb_to_recordset($2::jsonb) AS f(obligation text,invalidation jsonb)`,
      [partition, JSON.stringify(entries)],
    );
    await client.query(
      `INSERT INTO community.worker_page(task,partition_no,locator,lease,recovery_home,recovery_after)
       VALUES ('dependencies',0,'',$1,$2,repeat('0',64))`,
      [lease, partition],
    );
    await recoverFrontiers.run(client, { lease });
    const waiting = await client.query(
      `UPDATE community.worker_page SET attempt=2,due_at=statement_timestamp()+interval '1 minute'
       WHERE task='frontier' AND partition_no=$1`,
      [partition],
    );
    expect(waiting.rowCount).toBe(50);
    await recoverFrontiers.run(client, { lease });
    expect(
      (
        await client.query(
          `SELECT count(*)::int AS total, count(*) FILTER(WHERE attempt=2)::int AS retained
       FROM community.worker_page WHERE task='frontier' AND partition_no=$1`,
          [partition],
        )
      ).rows,
    ).toEqual([{ total: 51, retained: 50 }]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
