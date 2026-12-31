import { afterAll, beforeAll, expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import pg, { type PoolClient } from 'pg';
import {
  EFFECTS_CONSUMER,
  effectsRelay,
  launchWork,
  registerEffects,
  relayEffects,
  shutdownWork,
  type Effect,
  type NativeEffect,
} from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import type { CloudEvent, Envelope } from '../../src/events/log.ts';
import { settleChangePage } from '../../src/events/change-page.ts';
import { withConnection, withQueryAccounting } from '../../src/database/pool.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

// A single relay connection makes connection release before enqueue observable.
const relayPool = new pg.Pool({ connectionString: databaseUrl, max: 1, idleTimeoutMillis: 300_000 });
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const CREATED = 'com.rezics.subject.created.v1';
const REVISED = 'com.rezics.subject.revised.v1';
const CONTEXT_CREATED = 'com.rezics.semantic.context.created.v1';

const UNOBSERVED = 'com.rezics.economy.market.repair_accepted.v1';
const PUBLISHED = 'com.rezics.definitions.published.v1';
const WAKE = 'com.rezics.semantic.identity-epoch.bootstrap-scheduled.v1';
const ORIGINAL = 'com.rezics.semantic.canonical-generation.continuation.v1';

type Draft = { type: string; id: string; data: { id: string } };
type Appended = { epoch: number; position: bigint; eventIds: string[]; time: string };

const admissionOrder: string[] = [];
const legacyRuns: string[] = [];
const ownerRuns = new Map<string, number>();
let failAdmissionId: string | undefined;
let admissionFailure: Error | undefined;

async function insertOwnerItem(client: PoolClient, event: CloudEvent): Promise<void> {
  await client.query(
    `INSERT INTO pg_temp.effect_admission_owner_item(work_id,state,changed_at)
     VALUES ($1,'pending',$2) ON CONFLICT (work_id) DO NOTHING`,
    [event.id, event.time],
  );
}

async function runOwnerItem(event: CloudEvent): Promise<void> {
  await relayPool.query(
    `INSERT INTO pg_temp.effect_admission_owner_item(work_id,state,changed_at)
     VALUES ($1,'pending',$2) ON CONFLICT (work_id) DO NOTHING`,
    [event.id, event.time],
  );
  const result = await relayPool.query(
    `UPDATE pg_temp.effect_admission_owner_item SET state='processed'
     WHERE work_id=$1 AND state='pending' RETURNING work_id`,
    [event.id],
  );
  if ((result.rowCount ?? 0) > 0) ownerRuns.set(event.id, (ownerRuns.get(event.id) ?? 0) + 1);
}

const ownerEffect: Effect = {
  name: 'admission_owner',
  types: [CREATED],
  async admit(client, event) {
    admissionOrder.push(event.id);
    await insertOwnerItem(client, event);
  },
  run: runOwnerItem,
};

const inlineId = 'fae75706-9860-4d77-bb05-1631b8b033fe';
const legacyEffect: Effect = {
  name: 'legacy_record',
  types: [CREATED, REVISED],
  isNoop: (event) => event.id === inlineId,
  async run(event) {
    legacyRuns.push(event.id);
  },
};

const rollbackEffect: Effect = {
  name: 'admission_rollback',
  types: [CONTEXT_CREATED],
  async admit(client, event) {
    await insertOwnerItem(client, event);
    if (event.id === failAdmissionId) throw admissionFailure;
  },
  async run() {},
};

const nativeEffect: NativeEffect = {
  name: 'native_catalogue',
  types: [PUBLISHED],
  delivery: 'native',
  admit: insertOwnerItem,
};
let idle: boolean | Error = false;
let probes = 0;
const coordinates: string[] = [];
const inventoryEffect: Effect = {
  name: 'inventory_wake',
  types: [WAKE],
  async run() {
    throw new Error('Unexpected payload');
  },
  coordinateInput: {
    types: [WAKE],
    async idleAtAdmission(client) {
      probes++;
      // The only connection is held during admission. Read the actual uncommitted receipts.
      const { rows } = await client.query(
        "SELECT workflow_id FROM core.history_event_consumer WHERE consumer='inventory_wake' AND state='open'",
      );
      if (!rows.length) throw new Error('No admitted wake');
      if (idle instanceof Error) throw idle;
      return idle;
    },
    async run(event) {
      coordinates.push(event.sequence);
    },
  },
};
const emptyIds = new Set<string>();
const inspected: string[] = [];
const received: string[] = [];
const originalEffect: Effect = {
  name: 'empty_original',
  types: [ORIGINAL],
  emptyOriginals: {
    types: [ORIGINAL],
    async confirm(_, slots) {
      return slots.flatMap(({ envelope, eventSeq, workflowId }) => {
        const id = envelope.events[eventSeq]!.id;
        inspected.push(id);
        return emptyIds.has(id) ? [workflowId] : [];
      });
    },
  },
  async run(event) {
    received.push(event.id);
  },
};
const deferredClaims: string[] = [];
const deferredEffect: NativeEffect = {
  name: 'native_deferred',
  types: ['com.rezics.test.deferred.v1'],
  delivery: 'native',
  deferCompletion: true,
  async admit(_client, event, slot) {
    if (!slot || slot.envelope.events[slot.eventSeq] !== event) throw new Error('Missing deferred slot');
    deferredClaims.push(slot.workflowId);
  },
};
const subscribers = [
  ownerEffect,
  legacyEffect,
  rollbackEffect,
  nativeEffect,
  inventoryEffect,
  originalEffect,
  deferredEffect,
];
const effects = registerEffects(subscribers, relayPool);
const enqueue = effects.enqueue.bind(effects);

beforeAll(async () => {
  await relayPool.query(`CREATE TEMP TABLE effect_admission_owner_item (
    work_id uuid PRIMARY KEY,
    state text NOT NULL,
    changed_at timestamptz NOT NULL
  )`);
  await launchWork({ databaseUrl });
});

afterAll(async () => {
  await shutdownWork();
  await Promise.all([relayPool.end(), admin.end()]);
});

let nextPartition = 3600 + Math.floor(Math.random() * 300);
const freshPartition = () => nextPartition++;

async function append(partition: number, types: readonly string[]): Promise<Appended> {
  const events: Draft[] = types.map((type) => ({ type, id: crypto.randomUUID(), data: { id: crypto.randomUUID() } }));
  const time = new Date().toISOString();
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ epoch: number; position: string }>(
      'UPDATE core.partition SET position=position+1 WHERE partition_no=$1 RETURNING epoch,position::text',
      [partition],
    );
    const { epoch, position } = rows[0]!;
    for (const [eventSeq, event] of events.entries()) {
      await client.query(
        `INSERT INTO core.outbox
         (partition_no,position,event_seq,event_count,epoch,id,type,subject,data,recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          partition,
          position,
          eventSeq,
          events.length,
          epoch,
          event.id,
          event.type,
          event.data.id,
          JSON.stringify(
            event.type === WAKE
              ? { partition }
              : event.type === ORIGINAL
                ? { after: partition, limit: 1 }
                : event.type === UNOBSERVED
                  ? {}
                  : event.type === PUBLISHED
                    ? { digest: `sha256:${'1'.repeat(64)}` }
                    : event.data,
          ),
          time,
        ],
      );
    }
    await client.query('COMMIT');
    return { epoch, position: BigInt(position), eventIds: events.map((event) => event.id), time };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function checkpoint(partition: number): Promise<string> {
  const { rows } = await admin.query<{ position: string }>(
    'SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2',
    [EFFECTS_CONSUMER, partition],
  );
  return rows[0]?.position ?? '0';
}

async function ownerItem(id: string): Promise<{ state: string; changed_at: Date } | undefined> {
  const { rows } = await relayPool.query<{ state: string; changed_at: Date }>(
    'SELECT state,changed_at FROM pg_temp.effect_admission_owner_item WHERE work_id=$1',
    [id],
  );
  return rows[0];
}

function envelopeAt(partition: number, epoch: number, position: bigint): Envelope {
  return { partition, epoch, position, events: [] };
}

function eventFor(id: string, time: string): CloudEvent {
  return {
    specversion: '1.0',
    id,
    source: 'urn:rezics:test:admission',
    type: CREATED,
    time,
    datacontenttype: 'application/json',
    sequence: '0000000000000000001',
    data: { id },
  };
}

async function waitForWorkflow(id: string): Promise<void> {
  await DBOS.retrieveWorkflow(id).getResult();
}

test.serial(
  'one receipt transaction closes independently proved homes across a lost reply without covering active work',
  async () => {
    const homes = [];
    const ids: string[] = [];
    for (let index = 0; index < 16; index++) {
      const partition = freshPartition();
      const item = await append(partition, [index === 15 ? PUBLISHED : ORIGINAL]);
      homes.push({ partition_no: partition, position: item.position });
      ids.push(item.eventIds[0]!);
      if (index < 14) emptyIds.add(item.eventIds[0]!);
    }
    const relay = effectsRelay(relayPool, effects);
    const work = [{ consumer: EFFECTS_CONSUMER, projection: relay.projectionPage!, homes }];
    const calls: string[] = [];
    const admit = (lose: boolean) =>
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(text, _, dispatch) {
            calls.push(text);
            const response = await dispatch();
            if (text === 'COMMIT' && lose) throw new Error('Lost receipt commit response');
            return response;
          },
        },
        () => settleChangePage(relayPool, work),
      );
    try {
      await expect(admit(true)).rejects.toThrow('Lost receipt commit response');
      for (const { partition_no: home } of homes) expect(await checkpoint(home)).toBe('0');
      expect(calls.filter((text) => text === 'COMMIT')).toHaveLength(1);
      expect(inspected).toEqual(ids.slice(0, 15));
      calls.length = 0;
      emptyIds.clear();
      const done = await admit(false);
      expect(calls.filter((text) => text === 'COMMIT')).toHaveLength(1);
      expect(done.get(EFFECTS_CONSUMER)?.size).toBe(14);
      for (const [i, { partition_no: home, position }] of homes.entries())
        expect(await checkpoint(home)).toBe(i < 14 ? String(position) : '0');
      expect(inspected).toEqual(ids.slice(0, 15));
      expect(await ownerItem(ids[15]!)).toBeUndefined();
      const { rows } = await admin.query(
        `SELECT state,coordinate_only,count(*)::int AS total
      FROM core.history_event_consumer WHERE partition_no=ANY($1::integer[]) GROUP BY state,coordinate_only ORDER BY state`,
        [homes.map((h) => h.partition_no)],
      );
      expect(rows).toEqual([
        { state: 'completed', coordinate_only: true, total: 14 },
        { state: 'open', coordinate_only: false, total: 1 },
      ]);
    } finally {
      emptyIds.clear();
      inspected.length = 0;
    }
  },
);

test.serial('a sealed subscription set skips empty admissions and still transfers native-only events', async () => {
  const partition = freshPartition();
  const absent = await append(partition, [UNOBSERVED]);
  let checkouts = 0;
  const count = () => {
    checkouts += 1;
  };
  const late = { name: 'late_subscriber', types: [UNOBSERVED], run: async () => {} };
  subscribers.push(late);
  ownerEffect.types.push(UNOBSERVED);
  relayPool.on('acquire', count);
  try {
    expect(await relayEffects(relayPool, effects, partition)).toEqual({
      status: 'read',
      envelopes: 1,
      position: absent.position,
    });
  } finally {
    relayPool.off('acquire', count);
    ownerEffect.types.pop();
    subscribers.pop();
  }
  expect(checkouts).toBe(2);
  expect(await checkpoint(partition)).toBe(String(absent.position));
  expect(
    (
      await admin.query('SELECT consumer FROM core.history_event_consumer WHERE partition_no=$1 AND position=$2', [
        partition,
        String(absent.position),
      ])
    ).rows,
  ).toEqual([]);
  const source = envelopeAt(partition, absent.epoch, absent.position);
  for (const name of [late.name, ownerEffect.name])
    expect(await DBOS.getWorkflowStatus(effectWorkflowId(source, 0, name))).toBeFalsy();

  const observed = await append(partition, [UNOBSERVED]);
  const stages: string[] = [];
  checkouts = 0;
  relayPool.on('acquire', count);
  try {
    expect(await relayEffects(relayPool, effects, partition, (entry) => stages.push(entry.stage))).toEqual({
      status: 'read',
      envelopes: 1,
      position: observed.position,
    });
  } finally {
    relayPool.off('acquire', count);
  }
  expect(checkouts).toBe(2);
  expect(stages).toEqual(['read', 'released', 'prepare', 'enqueue', 'checkpoint', 'checkpoint_advanced']);

  const mixed = await append(partition, [UNOBSERVED, PUBLISHED]);
  expect(await relayEffects(relayPool, effects, partition)).toEqual({
    status: 'read',
    envelopes: 1,
    position: mixed.position,
  });
  expect(await checkpoint(partition)).toBe(String(mixed.position));
  expect(
    (
      await admin.query(
        'SELECT event_seq, consumer, state FROM core.history_event_consumer WHERE partition_no=$1 AND position=$2',
        [partition, String(mixed.position)],
      )
    ).rows,
  ).toEqual([{ event_seq: 1, consumer: nativeEffect.name, state: 'transferred' }]);
  expect((await ownerItem(mixed.eventIds[1]!))?.state).toBe('pending');
  expect(
    await DBOS.getWorkflowStatus(
      effectWorkflowId(envelopeAt(partition, mixed.epoch, mixed.position), 1, nativeEffect.name),
    ),
  ).toBeFalsy();
});

test.serial('an independent admission can reject an event with no registered subscribers', async () => {
  const partition = freshPartition();
  const item = await append(partition, [UNOBSERVED]);
  const rejection = new Error('independent relay admission rejected');
  const independent = {
    ...effects,
    async admit() {
      throw rejection;
    },
  };
  await expect(relayEffects(relayPool, independent, partition)).rejects.toBe(rejection);
  expect(await checkpoint(partition)).toBe('0');
  expect(await relayEffects(relayPool, effects, partition)).toEqual({
    status: 'read',
    envelopes: 1,
    position: item.position,
  });
});

test.serial('owner admission commits before enqueue and checkpoint advance with no relay checkout held', async () => {
  admissionOrder.length = 0;
  const partition = freshPartition();
  const appended = await append(partition, [CREATED]);
  const id = effectWorkflowId(envelopeAt(partition, appended.epoch, appended.position), 0, 'admission_owner');
  let enqueueObserved = false;

  effects.enqueue = async (envelopes) => {
    expect(relayPool.totalCount - relayPool.idleCount).toBe(0);
    const row = await ownerItem(appended.eventIds[0]!);
    expect(row?.state).toBe('pending');
    expect(row?.changed_at.getTime()).toBe(new Date(appended.time).getTime());
    expect(await checkpoint(partition)).toBe('0');
    expect(await DBOS.getWorkflowStatus(id)).toBeFalsy();
    enqueueObserved = true;
    await enqueue(envelopes);
  };
  try {
    expect(await relayEffects(relayPool, effects, partition)).toEqual({
      status: 'read',
      envelopes: 1,
      position: appended.position,
    });
  } finally {
    effects.enqueue = enqueue;
  }

  expect(enqueueObserved).toBe(true);
  expect(await checkpoint(partition)).toBe(String(appended.position));
  await waitForWorkflow(id);
  expect((await ownerItem(appended.eventIds[0]!))?.state).toBe('processed');
});

test.serial('an admission error rolls back all rows and prevents enqueue or checkpoint movement', async () => {
  admissionOrder.length = 0;
  const partition = freshPartition();
  const first = await append(partition, [CONTEXT_CREATED]);
  const second = await append(partition, [CONTEXT_CREATED]);
  const failure = new Error('owner admission failed');
  failAdmissionId = second.eventIds[0];
  admissionFailure = failure;
  let enqueueCalls = 0;
  effects.enqueue = async (envelopes) => {
    enqueueCalls += 1;
    await enqueue(envelopes);
  };
  try {
    await expect(relayEffects(relayPool, effects, partition)).rejects.toBe(failure);
  } finally {
    effects.enqueue = enqueue;
    failAdmissionId = undefined;
    admissionFailure = undefined;
  }

  expect(enqueueCalls).toBe(0);
  expect(await ownerItem(first.eventIds[0]!)).toBeUndefined();
  expect(await ownerItem(second.eventIds[0]!)).toBeUndefined();
  expect(await checkpoint(partition)).toBe('0');
});

test.serial(
  'matching admissions follow envelope position and event sequence while effects without admit still run',
  async () => {
    admissionOrder.length = 0;
    legacyRuns.length = 0;
    const partition = freshPartition();
    const first = await append(partition, [CREATED, CREATED]);
    const second = await append(partition, [CREATED]);

    expect((await relayEffects(relayPool, effects, partition)).status).toBe('read');
    expect(admissionOrder).toEqual([...first.eventIds, ...second.eventIds]);

    const work = [...first.eventIds, ...second.eventIds];
    await Promise.all(
      work.flatMap((eventId, index) => {
        const appended = index < first.eventIds.length ? first : second;
        const eventSeq = index < first.eventIds.length ? index : index - first.eventIds.length;
        const envelope = envelopeAt(partition, appended.epoch, appended.position);
        return [
          waitForWorkflow(effectWorkflowId(envelope, eventSeq, 'admission_owner')),
          waitForWorkflow(effectWorkflowId(envelope, eventSeq, 'legacy_record')),
        ];
      }),
    );
    expect(legacyRuns).toHaveLength(work.length);
    expect(new Set(legacyRuns)).toEqual(new Set(work));
  },
);

test.serial('immediate native transfer leaves open historical slots with their original owner', async () => {
  const partition = freshPartition();
  const events = [0, 1].map(() => ({ ...eventFor(crypto.randomUUID(), new Date().toISOString()), type: PUBLISHED }));
  const page = { ...envelopeAt(partition, 1, 1n), events };
  const ids = events.map((_, index) => effectWorkflowId(page, index, nativeEffect.name));
  await withConnection(relayPool, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query(
        'INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id) VALUES($1,1,0,$2,$3)',
        [partition, nativeEffect.name, ids[0]],
      );
      await effects.admit!(client, [page]);
      await effects.admit!(client, [page]);
      const receipts = await client.query(
        'SELECT state FROM core.history_event_consumer WHERE workflow_id=ANY($1::text[]) ORDER BY event_seq',
        [ids],
      );
      expect(receipts.rows).toEqual([{ state: 'open' }, { state: 'transferred' }]);
      const items = await client.query(
        'SELECT work_id FROM pg_temp.effect_admission_owner_item WHERE work_id IN ($1,$2)',
        events.map((event) => event.id),
      );
      expect(items.rows).toEqual([{ work_id: events[1]!.id }]);
    } finally {
      await client.query('ROLLBACK');
    }
  });
});

test.serial('native deferred work takes only a fresh slot and never completes the historical delivery', async () => {
  const partition = freshPartition();
  const envelope = envelopeAt(partition, 1, 1n);
  const events = [0, 1].map(() => ({
    ...eventFor(crypto.randomUUID(), new Date().toISOString()),
    type: deferredEffect.types[0]!,
  }));
  const page = { ...envelope, events };
  const ids = events.map((_, index) => effectWorkflowId(page, index, deferredEffect.name));
  await withConnection(relayPool, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query(
        'INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id) VALUES($1,1,0,$2,$3)',
        [partition, deferredEffect.name, ids[0]],
      );
      await effects.admit!(client, [page]);
      await effects.admit!(client, [page]);
      expect(deferredClaims).toEqual([ids[1]]);
      const rows = await client.query(
        'SELECT state FROM core.history_event_consumer WHERE workflow_id=ANY($1::text[])',
        [ids],
      );
      expect(rows.rows).toEqual([{ state: 'open' }, { state: 'open' }]);
    } finally {
      await client.query('ROLLBACK');
      deferredClaims.length = 0;
    }
  });
});

test.serial('pure effect receipts enter in bounded native batches and replay the same rows', async () => {
  const partition = freshPartition();
  const position = 1n;
  const events = Array.from({ length: 130 }, () => ({
    ...eventFor(crypto.randomUUID(), new Date().toISOString()),
    type: REVISED,
  }));
  const envelope = { ...envelopeAt(partition, 1, position), events };
  let inserts = 0;
  await withQueryAccounting(
    {
      async query(sql, _operands, dispatch) {
        if (sql.startsWith('INSERT INTO core.history_event_consumer')) inserts++;
        return dispatch();
      },
      connection: (dispatch) => dispatch(),
    },
    () =>
      withConnection(relayPool, async (client) => {
        await client.query('BEGIN');
        try {
          for (let attempt = 0; attempt < 2; attempt++) await effects.admit!(client, [envelope]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }),
  );
  const { rows } = await admin.query(
    `SELECT event_seq,consumer,workflow_id,state FROM core.history_event_consumer
     WHERE partition_no=$1 AND position=$2 ORDER BY event_seq`,
    [partition, position.toString()],
  );
  expect(inserts).toBe(4);
  expect(rows).toEqual(
    events.map((_event, event_seq) => ({
      event_seq,
      consumer: 'legacy_record',
      workflow_id: effectWorkflowId(envelope, event_seq, 'legacy_record'),
      state: 'open',
    })),
  );
});

test.serial('lost CAS and crash replay keep processed owner items and deterministic workflow identity', async () => {
  const lostCasPartition = freshPartition();
  const lostCasItem = await append(lostCasPartition, [CREATED]);
  const lostCasEnvelope = envelopeAt(lostCasPartition, lostCasItem.epoch, lostCasItem.position);
  const lostCasWorkflow = effectWorkflowId(lostCasEnvelope, 0, 'admission_owner');
  let competitorEntered = false;
  let competitorResult: Awaited<ReturnType<typeof relayEffects>> | undefined;
  effects.enqueue = async (envelopes) => {
    if (!competitorEntered) {
      competitorEntered = true;
      competitorResult = await relayEffects(relayPool, effects, lostCasPartition);
    }
    await enqueue(envelopes);
  };
  let lostCas: Awaited<ReturnType<typeof relayEffects>>;
  try {
    lostCas = await relayEffects(relayPool, effects, lostCasPartition);
  } finally {
    effects.enqueue = enqueue;
  }
  expect(competitorResult).toEqual({ status: 'read', envelopes: 1, position: lostCasItem.position });
  expect(lostCas).toEqual({ status: 'busy' });
  await waitForWorkflow(lostCasWorkflow);
  expect((await ownerItem(lostCasItem.eventIds[0]!))?.state).toBe('processed');

  const crashPartition = freshPartition();
  const crashItem = await append(crashPartition, [CREATED]);
  const crashEnvelope = envelopeAt(crashPartition, crashItem.epoch, crashItem.position);
  const stableId = effectWorkflowId(crashEnvelope, 0, 'admission_owner');
  const failure = new Error('relay stopped after workflow enqueue');
  let failOnce = true;
  effects.enqueue = async (envelopes) => {
    await enqueue(envelopes);
    if (failOnce) {
      failOnce = false;
      throw failure;
    }
  };
  try {
    await expect(relayEffects(relayPool, effects, crashPartition)).rejects.toBe(failure);
  } finally {
    effects.enqueue = enqueue;
  }
  await waitForWorkflow(stableId);
  const processedRuns = ownerRuns.get(crashItem.eventIds[0]!) ?? 0;
  expect(processedRuns).toBe(1);
  expect(await checkpoint(crashPartition)).toBe('0');

  expect(await relayEffects(relayPool, effects, crashPartition)).toEqual({
    status: 'read',
    envelopes: 1,
    position: crashItem.position,
  });
  await waitForWorkflow(stableId);
  expect(effectWorkflowId(crashEnvelope, 0, 'admission_owner')).toBe(stableId);
  expect(ownerRuns.get(crashItem.eventIds[0]!)).toBe(processedRuns);
  expect((await ownerItem(crashItem.eventIds[0]!))?.state).toBe('processed');
  expect(await checkpoint(crashPartition)).toBe(String(crashItem.position));

  const missingId = crypto.randomUUID();
  const missingTime = new Date().toISOString();
  await runOwnerItem(eventFor(missingId, missingTime));
  const restored = await ownerItem(missingId);
  expect(restored?.state).toBe('processed');
  expect(restored?.changed_at.getTime()).toBe(new Date(missingTime).getTime());
});

test.serial(
  'one inline no-op preserves the same event for other subscribers and the adjacent slot for dispatch',
  async () => {
    const partition = freshPartition();
    const events = [inlineId, crypto.randomUUID()].map((id) => eventFor(id, new Date().toISOString()));
    const envelope = { ...envelopeAt(partition, 1, 1n), events };
    const id = (seq: number, name: string) => effectWorkflowId(envelope, seq, name);
    const original = legacyEffect.isNoop!;
    try {
      // Registration seals the declaration before either phase.
      legacyEffect.isNoop = () => true;
      await withConnection(relayPool, async (client) => {
        await client.query('BEGIN');
        try {
          await effects.admit!(client, [envelope]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });
      await effects.enqueue([envelope]);
    } finally {
      legacyEffect.isNoop = original;
    }
    await Promise.all([
      waitForWorkflow(id(0, ownerEffect.name)),
      waitForWorkflow(id(1, ownerEffect.name)),
      waitForWorkflow(id(1, legacyEffect.name)),
    ]);
    expect(await DBOS.getWorkflowStatus(id(0, legacyEffect.name))).toBeFalsy();
    expect(ownerRuns.get(inlineId)).toBe(1);
    expect(legacyRuns).not.toContain(inlineId);
    expect(legacyRuns).toContain(events[1]!.id);
    const rows = (
      await admin.query(
        'SELECT workflow_id, state FROM core.history_event_consumer WHERE partition_no=$1 ORDER BY event_seq,consumer',
        [partition],
      )
    ).rows;
    expect(rows).toEqual(
      [0, 1].flatMap((seq) =>
        [ownerEffect.name, legacyEffect.name].map((name) => ({ workflow_id: id(seq, name), state: 'completed' })),
      ),
    );
  },
);

test.serial(
  'an inline no-op cannot bypass native custody, owner admission, coordinate input or a dedicated queue',
  () => {
    const isNoop = () => true;
    expect(() => registerEffects([{ ...ownerEffect, isNoop }], relayPool)).toThrow('Invalid no-op declaration');
    const native = { ...nativeEffect, isNoop };
    expect(() => registerEffects([native], relayPool)).toThrow('Invalid no-op declaration');
    expect(() => registerEffects([{ ...legacyEffect, queue: 'governance', isNoop }], relayPool)).toThrow(
      'Invalid no-op declaration',
    );
    expect(() =>
      registerEffects([{ ...legacyEffect, coordinateInput: { types: [CREATED], async run() {} }, isNoop }], relayPool),
    ).toThrow('Invalid no-op declaration');
    for (const invalid of [
      { ...inventoryEffect, queue: 'governance' as const },
      { ...inventoryEffect, admit: insertOwnerItem },
      { ...inventoryEffect, name: 'semantic_erasure_locator' },
    ])
      expect(() => registerEffects([invalid], relayPool)).toThrow('Invalid inventory wake');
  },
);

test.serial('History and erasure checkpoints cannot create another consumer obligation', () => {
  for (const effect of [legacyEffect, nativeEffect]) {
    for (const type of [
      'com.rezics.history.family-coverage-advanced.v1',
      'com.rezics.access.erasure-progressed.v1',
      'com.rezics.history.erasure-acknowledged.v1',
    ])
      expect(() => registerEffects([{ ...effect, types: [type] }], relayPool)).toThrow(
        'checkpoint has no effect consumers',
      );
  }
});

test.serial('only a committed idle inventory can close this batch of coordinate wakes', async () => {
  const partition = freshPartition();
  const first = await append(partition, [WAKE, PUBLISHED, WAKE]);
  const dispatch = () => relayEffects(relayPool, effects, partition);
  const records = async () =>
    (
      await admin.query(
        'SELECT state,coordinate_only FROM core.history_event_consumer WHERE partition_no=$1 ORDER BY position,event_seq',
        [partition],
      )
    ).rows;
  const id = (entry: Appended, seq: number) =>
    effectWorkflowId(envelopeAt(partition, entry.epoch, entry.position), seq, inventoryEffect.name);
  idle = new Error('Inventory unavailable');
  await expect(dispatch()).rejects.toThrow('Inventory unavailable');
  expect(await checkpoint(partition)).toBe('0');
  expect(await records()).toEqual([]);
  expect(await ownerItem(first.eventIds[1]!)).toBeUndefined();
  idle = true;
  expect((await dispatch()).status).toBe('read');
  expect(probes).toBe(2);
  for (const seq of [0, 2]) expect(await DBOS.getWorkflowStatus(id(first, seq))).toBeFalsy();
  expect(await records()).toEqual([
    { state: 'completed', coordinate_only: true },
    { state: 'transferred', coordinate_only: false },
    { state: 'completed', coordinate_only: true },
  ]);
  expect(await checkpoint(partition)).toBe(String(first.position));
  const later = await append(partition, [WAKE]);
  idle = false;
  expect((await dispatch()).status).toBe('read');
  await waitForWorkflow(id(later, 0));
  expect(coordinates).toEqual([String(later.position).padStart(19, '0')]);
  expect(probes).toBe(3);
  // A previous open copy may belong to an SDK workflow. A new idle
  // observation applies only to the second, newly inserted wake.
  const mixed = await append(partition, [WAKE, WAKE]);
  await admin.query(
    'INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id) VALUES ($1,$2,0,$3,$4)',
    [partition, String(mixed.position), inventoryEffect.name, id(mixed, 0)],
  );
  idle = true;
  expect((await dispatch()).status).toBe('read');
  await waitForWorkflow(id(mixed, 0));
  expect(await DBOS.getWorkflowStatus(id(mixed, 1))).toBeFalsy();
  expect(coordinates.at(-1)).toBe(String(mixed.position).padStart(19, '0'));
  idle = false;
});

test.serial(
  'only fresh exact receipts can retire empty originals and a lost checkpoint preserves that decision',
  async () => {
    const partition = freshPartition();
    const first = await append(partition, [ORIGINAL, ORIGINAL, ORIGINAL]);
    const target = (slot: number) =>
      effectWorkflowId(envelopeAt(partition, first.epoch, first.position), slot, originalEffect.name);
    emptyIds.add(first.eventIds[0]!);
    emptyIds.add(first.eventIds[2]!);
    // Dispatch could already have started for this receipt, even if the gate is now empty.
    await admin.query(
      'INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id) VALUES ($1,$2,2,$3,$4)',
      [partition, String(first.position), originalEffect.name, target(2)],
    );
    const dispatch = () => relayEffects(relayPool, effects, partition);
    expect((await dispatch()).status).toBe('read');
    await waitForWorkflow(target(1));
    await waitForWorkflow(target(2));
    emptyIds.clear();
    await admin.query(
      'UPDATE core.consumer_checkpoint SET epoch=NULL,position=0 WHERE consumer=$1 AND partition_no=$2',
      [EFFECTS_CONSUMER, partition],
    );
    expect((await dispatch()).status).toBe('read');
    expect(await DBOS.getWorkflowStatus(target(0))).toBeFalsy();
    expect(inspected).toEqual(first.eventIds.slice(0, 2));
    expect(received.sort()).toEqual(first.eventIds.slice(1).sort());
    expect(
      (
        await admin.query(
          'SELECT state,coordinate_only FROM core.history_event_consumer WHERE partition_no=$1 AND consumer=$2 ORDER BY event_seq',
          [partition, originalEffect.name],
        )
      ).rows,
    ).toEqual([
      { state: 'completed', coordinate_only: true },
      { state: 'completed', coordinate_only: false },
      { state: 'completed', coordinate_only: false },
    ]);
  },
);
