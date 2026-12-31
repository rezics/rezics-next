import { DBOS } from '@dbos-inc/dbos-sdk';
import pg, { type Pool, type PoolClient } from 'pg';
import { DBOS_SCHEMA, WORK_APPLICATION } from '../work/client.ts';
import { createWorkClient } from '../work/client.ts';
import { completeLocatorWork, ERASURE_LOCATOR_EFFECTS, openLocatorWork } from '../access/erasure.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { LOCATOR_EFFECTS_QUEUE, MEDIA_QUEUE, WORK_QUEUES } from '../work/queues.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import type { Relay } from './relays.ts';
import { lookupEventType } from './catalogue.ts';
import { projectBatch, type CloudEvent, type Envelope, type ProjectionProgress } from './log.ts';
import { effectWorkflowId } from './effect-workflow-id.ts';
import scanIdentityAdmission from './scan-identity-admission.sql';
import {
  associateIdentityFxOriginal,
  isIdentityOriginalEffect,
  requireIdentityFxOriginalDispatch,
} from '../history/application/index.ts';

export { DBOS_SCHEMA } from '../work/client.ts';
export const EFFECTS_QUEUE = 'effects';
export const EFFECTS_CONSUMER = 'effects';

export type EffectCoordinates = Pick<CloudEvent, 'source' | 'sequence' | 'type'>;
export type EffectSlot = {
  envelope: Envelope;
  eventSeq: number;
  workflowId: string;
};
export type Effect = {
  name: string;
  types: string[];
  delivery?: undefined;
  queue?: typeof MEDIA_QUEUE | 'governance';
  run(event: CloudEvent): Promise<void>;
  /** A pure, replay-stable proof that this delivery has no work. A true result
   * retains a completed consumer receipt and creates no workflow. */
  isNoop?: (event: Readonly<CloudEvent>) => boolean;
  /** Same-position delivery receipts owned by the installed Semantic locator.
   * Only new source slots can transfer. A previously opened job keeps its own ID. */
  transferLocatorSources?: (client: PoolClient, slots: readonly EffectSlot[]) => Promise<readonly string[]>;
  /** The owner may close a fresh receipt after proving its committed original
   * has no dependents. Later dependents must supply their own durable wake. */
  emptyOriginals?: {
    types: readonly string[];
    confirm(client: PoolClient, slots: readonly EffectSlot[]): Promise<readonly string[]>;
  };
  coordinateInput?: {
    types: readonly string[];
    run(event: EffectCoordinates): Promise<void>;
    /** For inventory wakes only. Later native work must have its own durable wake. */
    idleAtAdmission?: (client: PoolClient) => Promise<boolean>;
  };
  admit?: (client: PoolClient, event: CloudEvent) => Promise<void>;
};
export type NativeEffect = {
  name: string;
  types: string[];
  delivery: 'native';
  /** A page consumer claims only a freshly inserted receipt, in this very
   * transaction. The original remains open until the owner settles the slot. */
  deferCompletion?: true;
  admit(client: PoolClient, event: CloudEvent, slot?: EffectSlot): Promise<void>;
  /** Handles durable generic deliveries queued before this consumer moved to native admission. */
  run?: Effect['run'];
};
type RegisteredEffect = Effect | NativeEffect;

// Only the committing relay can mint this handoff. A rollback, failed commit, or
// independent enqueue gets no evidence, even when it reuses the same event objects.
const committed = Symbol('committed effect receipts');
type AdmittedReceipts = { [committed]: readonly Envelope[]; workflows: ReadonlySet<string> };
type RegisteredEffects = {
  enqueue(envelopes: readonly Envelope[], closed?: AdmittedReceipts): Promise<void>;
  admit?: (
    client: PoolClient,
    envelopes: readonly Envelope[],
    close?: (workflows: ReadonlySet<string>) => void,
  ) => Promise<void>;
  scanPriority?: NonNullable<Relay['scanPriority']>;
};
const hasAdmissionSubscribers = new WeakMap<
  NonNullable<RegisteredEffects['admit']>,
  (envelopes: readonly Envelope[]) => boolean
>();
const identityOriginalPreparations = new WeakMap<
  RegisteredEffects,
  (envelopes: readonly Envelope[]) => Promise<void>
>();
type ReceiptPage = (pool: Pool, sources: ReadonlyMap<number, readonly Envelope[]>) => Promise<ReadonlySet<number>>;
const receiptPages = new WeakMap<RegisteredEffects, ReceiptPage>();

type WorkOptions = { databaseUrl: string; executorId?: string; systemDatabasePool?: Pool };

type ConsumerReceipt = [partition: number, position: string, sequence: number, name: string, workflow: string];
const maxReceiptBatch = 128;
const insertConsumerReceipt =
  'INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)';

async function insertConsumerReceipts(client: PoolClient, receipts: ConsumerReceipt[], trackNew = false) {
  const returning = trackNew ? ' RETURNING workflow_id' : '';
  if (receipts.length === 1) {
    return client.query<{ workflow_id: string }>(
      `${insertConsumerReceipt} VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING${returning}`,
      receipts[0],
    );
  } else if (receipts.length > 1) {
    return client.query<{ workflow_id: string }>(
      `${insertConsumerReceipt}
       SELECT partition_no,position,event_seq,consumer,workflow_id
       FROM unnest($1::integer[],$2::bigint[],$3::integer[],$4::text[],$5::text[])
       WITH ORDINALITY AS items(partition_no,position,event_seq,consumer,workflow_id,ordinal)
       ORDER BY ordinal ON CONFLICT DO NOTHING${returning}`,
      [
        receipts.map(([partition]) => partition),
        receipts.map(([, position]) => position),
        receipts.map(([, , sequence]) => sequence),
        receipts.map(([, , , name]) => name),
        receipts.map(([, , , , workflow]) => workflow),
      ],
    );
  }
}

export function registerEffects(effects: RegisteredEffect[], pool: Pool): RegisteredEffects {
  const byName = new Map<string, RegisteredEffect>();
  const subscribers = new Map<string, RegisteredEffect[]>();
  const noops = new Map<RegisteredEffect, NonNullable<Effect['isNoop']>>();
  const originals = new Map<
    RegisteredEffect,
    { types: Set<string>; confirm: NonNullable<Effect['emptyOriginals']>['confirm'] }
  >();
  let locator: { effect: Effect; transfer: NonNullable<Effect['transferLocatorSources']> } | undefined;
  const inventory = new Map<RegisteredEffect, { types: Set<string>; idle: (client: PoolClient) => Promise<boolean> }>();
  for (const effect of effects) {
    if (!/^[a-z][a-z0-9_]{0,62}$/.test(effect.name)) throw new RangeError(`Invalid effect name: ${effect.name}`);
    if (byName.has(effect.name)) throw new RangeError(`Duplicate effect name: ${effect.name}`);
    if (
      effect.delivery !== 'native' &&
      effect.coordinateInput?.types.some(
        (type) => !effect.types.includes(type) || isIdentityOriginalEffect(effect, { type }),
      )
    )
      throw new TypeError(`Invalid coordinate-only events for effect ${effect.name}`);
    if (effect.delivery === 'native' && 'isNoop' in effect)
      throw new TypeError(`Invalid no-op declaration for effect ${effect.name}`);
    if (effect.delivery === 'native' && 'transferLocatorSources' in effect)
      throw new TypeError(`Invalid native locator receiver for effect ${effect.name}`);
    if ('emptyOriginals' in effect && effect.emptyOriginals !== undefined) {
      const { types, confirm } = effect.emptyOriginals;
      if (
        effect.delivery === 'native' ||
        !types.length ||
        typeof confirm !== 'function' ||
        effect.admit ||
        effect.isNoop ||
        effect.coordinateInput?.idleAtAdmission ||
        effect.queue ||
        effect.transferLocatorSources ||
        ERASURE_LOCATOR_EFFECTS.has(effect.name) ||
        types.some((type) => !effect.types.includes(type) || isIdentityOriginalEffect(effect, { type }))
      )
        throw new TypeError(`Invalid empty original declaration for effect ${effect.name}`);
      originals.set(effect, { types: new Set(types), confirm });
    }
    if (effect.delivery !== 'native' && effect.transferLocatorSources !== undefined) {
      if (
        effect.name !== 'semantic_erasure_locator' ||
        effect.admit ||
        effect.queue ||
        typeof effect.transferLocatorSources !== 'function'
      )
        throw new TypeError(`Invalid locator receiver for effect ${effect.name}`);
      locator = { effect, transfer: effect.transferLocatorSources };
    }
    if ('coordinateInput' in effect && effect.coordinateInput?.idleAtAdmission !== undefined) {
      const { types, idleAtAdmission } = effect.coordinateInput;
      if (
        typeof idleAtAdmission !== 'function' ||
        !types.length ||
        effect.admit ||
        effect.queue ||
        ERASURE_LOCATOR_EFFECTS.has(effect.name) ||
        effect.types.some((type) => isIdentityOriginalEffect(effect, { type }))
      )
        throw new TypeError(`Invalid inventory wake for effect ${effect.name}`);
      inventory.set(effect, { types: new Set(types), idle: idleAtAdmission });
    }
    if (effect.delivery !== 'native' && effect.isNoop !== undefined) {
      if (
        typeof effect.isNoop !== 'function' ||
        effect.admit ||
        effect.coordinateInput ||
        effect.queue ||
        ERASURE_LOCATOR_EFFECTS.has(effect.name) ||
        effect.types.some((type) => isIdentityOriginalEffect(effect, { type }))
      )
        throw new TypeError(`Invalid no-op declaration for effect ${effect.name}`);
      noops.set(effect, effect.isNoop);
    }
    byName.set(effect.name, effect);
    for (const type of new Set(effect.types)) {
      if (type === 'com.rezics.access.erasure-progressed.v1' || type === 'com.rezics.history.erasure-acknowledged.v1')
        throw new TypeError('An erasure checkpoint has no effect consumers');
      if (type === 'com.rezics.history.minimized.v1') throw new TypeError('A minimized marker has no effect consumers');
      if (type === 'com.rezics.history.family-coverage-advanced.v1')
        throw new TypeError('A History family checkpoint has no effect consumers');
      if (!lookupEventType(type)) throw new RangeError(`Unknown event type for effect ${effect.name}: ${type}`);
      const registered = subscribers.get(type) ?? [];
      if (registered.length === 32) throw new TypeError('History effect fanout exceeds 32 consumers');
      registered.push(effect);
      subscribers.set(type, registered);
    }
  }

  // Admission and dispatch consult the same sealed declaration. Already queued
  // deliveries still execute the original run method on replay.
  const isNoop = (effect: RegisteredEffect, event: CloudEvent) => noops.get(effect)?.(event) === true;

  const runEffect = DBOS.registerStep(
    async (name: string, event: CloudEvent | EffectCoordinates) => {
      const effect = byName.get(name);
      if (!effect?.run) throw new Error('Unknown durable effect');
      const coordinateOnly = !('data' in event);
      if (coordinateOnly) {
        if (
          effect.delivery === 'native' ||
          !effect.coordinateInput?.types.includes(event.type) ||
          Object.keys(event).length !== 3 ||
          typeof event.source !== 'string' ||
          typeof event.sequence !== 'string'
        )
          throw new TypeError('Invalid coordinate-only effect input');
        await effect.coordinateInput.run(event);
      } else {
        if (isIdentityOriginalEffect(effect, event)) requireIdentityFxOriginalDispatch(effect, pool);
        await effect.run(event);
      }
      await pool.query(
        `UPDATE core.history_event_consumer SET state='completed',coordinate_only=$3
           WHERE workflow_id=$1 AND consumer=$2 AND state='open'`,
        [DBOS.workflowID, name, coordinateOnly],
      );
    },
    { name: 'effect.run', retriesAllowed: true, intervalSeconds: 1, backoffRate: 2, maxAttempts: 10 },
  );
  const done = DBOS.registerStep(
    async (workflowId: string) => {
      await completeLocatorWork(pool, workflowId);
    },
    { name: 'effect.locator.done', retriesAllowed: true, maxAttempts: 10 },
  );
  const workflow = DBOS.registerWorkflow(
    async (name: string, event: CloudEvent | EffectCoordinates) => {
      await runEffect(name, event);
      if (ERASURE_LOCATOR_EFFECTS.has(name)) await done(DBOS.workflowID!);
    },
    { name: 'effect' },
  );

  const admit: NonNullable<RegisteredEffects['admit']> = async (client, envelopes, close) => {
    const orderedEnvelopes = envelopes
      .map((envelope, index) => ({ envelope, index }))
      .sort((left, right) => {
        if (left.envelope.position < right.envelope.position) return -1;
        if (left.envelope.position > right.envelope.position) return 1;
        return left.index - right.index;
      });
    const pending: ConsumerReceipt[] = [];
    const completed: string[] = [];
    const wakes = new Map<RegisteredEffect, string[]>();
    const locators: EffectSlot[] = [];
    const candidates = new Map<RegisteredEffect, EffectSlot[]>();
    const inserted = new Set<string>();
    const flush = async () => {
      const result = await insertConsumerReceipts(
        client,
        pending,
        candidates.size > 0 || completed.length > 0 || wakes.size > 0,
      );
      if (result) for (const row of result.rows) inserted.add(row.workflow_id);
      pending.length = 0;
      if (!completed.length) return;
      // Also closes an exact receipt left open by a crash before enqueue.
      // Only a new no-op receipt proves there was no payload-bearing
      // delivery. A pre-existing open workflow retains its own obligation.
      await client.query(
        `UPDATE core.history_event_consumer SET state='completed',coordinate_only=workflow_id=ANY($2::text[])
          WHERE workflow_id=ANY($1::text[]) AND state='open'`,
        [completed, completed.filter((id) => inserted.has(id))],
      );
      completed.length = 0;
    };
    for (const { envelope } of orderedEnvelopes) {
      const position = envelope.position.toString();
      for (const [eventSeq, event] of envelope.events.entries()) {
        for (const effect of subscribers.get(event.type) ?? []) {
          const receipt: ConsumerReceipt = [
            envelope.partition,
            position,
            eventSeq,
            effect.name,
            effectWorkflowId(envelope, eventSeq, effect.name),
          ];
          if (!effect.admit) {
            pending.push(receipt);
            if (isNoop(effect, event)) completed.push(receipt[4]);
            if (close && effect === locator?.effect) locators.push({ envelope, eventSeq, workflowId: receipt[4] });
            if (close && originals.get(effect)?.types.has(event.type)) {
              const slots = candidates.get(effect) ?? [];
              slots.push({ envelope, eventSeq, workflowId: receipt[4] });
              candidates.set(effect, slots);
            }
            if (close && inventory.get(effect)?.types.has(event.type)) {
              const ids = wakes.get(effect) ?? [];
              ids.push(receipt[4]);
              wakes.set(effect, ids);
            }
            if (pending.length === maxReceiptBatch) await flush();
            continue;
          }
          // The callback sees all preceding receipts and its own row before it can transfer native custody.
          if (pending.length) await flush();
          if (effect.delivery === 'native' && effect.deferCompletion) {
            const fresh = await insertConsumerReceipts(client, [receipt], true);
            // A pre-existing open receipt may still belong to an older SDK
            // delivery. A replay must never take it over or reopen a closed one.
            if (fresh?.rowCount === 1)
              await effect.admit(client, event, { envelope, eventSeq, workflowId: receipt[4] });
            continue;
          }
          await insertConsumerReceipts(client, [receipt]);
          await effect.admit(client, event);
          if (effect.delivery === 'native')
            await client.query(
              `UPDATE core.history_event_consumer SET state='transferred'
                 WHERE partition_no=$1 AND position=$2 AND event_seq=$3 AND consumer=$4 AND state='open'`,
              [envelope.partition, position, eventSeq, effect.name],
            );
        }
      }
    }
    if (pending.length) await flush();
    if (!wakes.size && !locators.length && !candidates.size) return;
    // The source envelopes committed before this inventory snapshot. Run at most one
    // indexed frontier check per subscriber, after all native admissions in the batch.
    const closed = new Set<string>();
    // Idle inventory proves an empty obligation only for new receipts. On
    // replay, recover the original permanent disposition even if a later
    // producer has independent work. Never absorb a previous SDK dispatch.
    const closeFresh = async (consumer: string, settle: string[], replay: string[]) => {
      if (!settle.length && !replay.length) return;
      // An earlier open receipt may already have a dispatched workflow. Only
      // recover the permanent terminal disposition after an uncertain commit.
      const { rows } = await client.query<{ workflow_id: string }>({
        name: 'effect_confirm_empty_originals_v1',
        text: `WITH settled AS (
            UPDATE core.history_event_consumer SET state='completed',coordinate_only=true
            WHERE consumer=$1 AND workflow_id=ANY($2::text[]) AND state='open'
            RETURNING workflow_id
          )
          SELECT workflow_id FROM settled
          UNION ALL
          SELECT workflow_id FROM core.history_event_consumer
          WHERE consumer=$1 AND workflow_id=ANY($3::text[]) AND state='completed' AND coordinate_only`,
        values: [consumer, settle, replay],
      });
      for (const row of rows) closed.add(row.workflow_id);
    };
    for (const [effect, candidatesForOwner] of candidates) {
      for (let offset = 0; offset < candidatesForOwner.length; offset += maxReceiptBatch) {
        const slots = candidatesForOwner.slice(offset, offset + maxReceiptBatch);
        const fresh = slots.filter(({ workflowId }) => inserted.has(workflowId));
        const empty = new Set(fresh.length ? await originals.get(effect)!.confirm(client, fresh) : []);
        const settle = fresh.filter(({ workflowId }) => empty.has(workflowId)).map(({ workflowId }) => workflowId);
        const replay = slots.filter(({ workflowId }) => !inserted.has(workflowId)).map(({ workflowId }) => workflowId);
        await closeFresh(effect.name, settle, replay);
      }
    }
    if (locator) {
      for (let offset = 0; offset < locators.length; offset += maxReceiptBatch) {
        const slots = locators.slice(offset, offset + maxReceiptBatch);
        const admitted = new Set(await locator.transfer(client, slots));
        for (const { workflowId } of slots) if (admitted.has(workflowId)) closed.add(workflowId);
      }
    }
    for (const [effect, ids] of wakes) {
      const idle = ids.some((id) => inserted.has(id)) && (await inventory.get(effect)!.idle(client)) === true;
      for (let offset = 0; offset < ids.length; offset += maxReceiptBatch) {
        const batch = ids.slice(offset, offset + maxReceiptBatch);
        await closeFresh(
          effect.name,
          idle ? batch.filter((id) => inserted.has(id)) : [],
          batch.filter((id) => !inserted.has(id)),
        );
      }
    }
    if (closed.size) close?.(closed);
  };

  // Independent native source and receiving commands finish before the generic consumer
  // transaction opens. Neither a consumer state nor a child receipt issues this association.
  const prepareIdentityOriginals = async (envelopes: readonly Envelope[]) => {
    for (const envelope of envelopes)
      for (const [eventSeq, event] of envelope.events.entries()) {
        for (const effect of byName.values())
          if (effect.delivery !== 'native' && isIdentityOriginalEffect(effect, event)) {
            await associateIdentityFxOriginal(
              effect,
              pool,
              envelope,
              eventSeq,
              effectWorkflowId(envelope, eventSeq, effect.name),
            );
          }
      }
  };

  const registered: RegisteredEffects = {
    admit,
    ...(subscribers
      .get(IDENTITY_EPOCH_ADMITTED)
      ?.some((effect) => effect.delivery !== 'native' && effect.queue === 'governance') && {
      scanPriority: (client: PoolClient) => scanIdentityAdmission.run(client, { consumer: EFFECTS_CONSUMER }),
    }),
    async enqueue(envelopes, closed) {
      // Direct enqueuers converge on the same durable original too.
      await prepareIdentityOriginals(envelopes);
      const partitions = new Map<
        number,
        Array<{ envelope: Envelope; eventSeq: number; event: CloudEvent; effect: Effect }>
      >();
      for (const envelope of envelopes) {
        for (const [eventSeq, event] of envelope.events.entries()) {
          for (const effect of subscribers.get(event.type) ?? []) {
            if (effect.delivery !== 'native' && !isNoop(effect, event)) {
              if (
                closed?.[committed] === envelopes &&
                (effect === locator?.effect ||
                  inventory.get(effect)?.types.has(event.type) ||
                  originals.get(effect)?.types.has(event.type)) &&
                closed.workflows.has(effectWorkflowId(envelope, eventSeq, effect.name))
              )
                continue;
              const jobs = partitions.get(envelope.partition) ?? [];
              jobs.push({ envelope, eventSeq, event, effect });
              partitions.set(envelope.partition, jobs);
            }
          }
        }
      }
      const locatorRows = [...partitions.values()].flatMap((jobs) =>
        jobs
          .filter(({ effect }) => ERASURE_LOCATOR_EFFECTS.has(effect.name))
          .map(({ envelope, eventSeq, effect }) => ({
            workflow_id: effectWorkflowId(envelope, eventSeq, effect.name),
            effect: effect.name,
          })),
      );
      if (locatorRows.length > 0) {
        // A separate autocommit transaction precedes every enqueue, including partial batch failure.
        await openLocatorWork(pool, locatorRows);
      }
      await Promise.all(
        [...partitions.entries()].map(async ([partition, jobs]) => {
          jobs.sort((left, right) =>
            left.envelope.position === right.envelope.position
              ? left.eventSeq - right.eventSeq
              : left.envelope.position < right.envelope.position
                ? -1
                : 1,
          );
          for (const { envelope, eventSeq, event, effect } of jobs) {
            if (isIdentityOriginalEffect(effect, event)) requireIdentityFxOriginalDispatch(effect, pool);
            const input = effect.coordinateInput?.types.includes(event.type)
              ? {
                  source: `urn:rezics:log:${envelope.partition}.${envelope.epoch}`,
                  sequence: envelope.position.toString().padStart(19, '0'),
                  type: event.type,
                }
              : event;
            const queue = ERASURE_LOCATOR_EFFECTS.has(effect.name)
              ? LOCATOR_EFFECTS_QUEUE
              : (effect.queue ?? EFFECTS_QUEUE);
            await DBOS.startWorkflow(workflow, {
              workflowID: effectWorkflowId(envelope, eventSeq, effect.name),
              workflowIDReusePolicy: 'return-existing',
              queueName: queue,
              ...(queue === 'governance'
                ? {}
                : { enqueueOptions: { queuePartitionKey: `${effect.name}:${partition}` } }),
            })(effect.name, input);
          }
        }),
      );
    },
  };
  hasAdmissionSubscribers.set(admit, (envelopes) =>
    envelopes.some((envelope) => envelope.events.some((event) => subscribers.has(event.type))),
  );
  identityOriginalPreparations.set(registered, prepareIdentityOriginals);
  const enqueue = registered.enqueue;
  receiptPages.set(registered, async (pool, sources) => {
    // Only the registry that owns the complete delivery contract can prove
    // a page terminal. Receipt metadata is shared. Native owner callbacks,
    // identity associations and actual workflow dispatch stay single-home.
    const covered = new Set<number>();
    if (registered.admit !== admit || registered.enqueue !== enqueue || sources.size > 32) return covered;
    const selected: Envelope[] = [];
    const needs = new Map<number, string[]>();
    let budget = maxReceiptBatch;
    next: for (const [home, slice] of sources) {
      let count = 0;
      const required: string[] = [];
      for (const envelope of slice) {
        if (envelope.partition !== home) continue next;
        for (const [index, event] of envelope.events.entries()) {
          for (const effect of subscribers.get(event.type) ?? []) {
            if (
              ++count > budget ||
              effect.delivery === 'native' ||
              effect.admit ||
              isIdentityOriginalEffect(effect, event)
            )
              continue next;
            if (isNoop(effect, event)) continue;
            if (
              effect !== locator?.effect &&
              !inventory.get(effect)?.types.has(event.type) &&
              !originals.get(effect)?.types.has(event.type)
            )
              continue next;
            required.push(effectWorkflowId(envelope, index, effect.name));
          }
        }
      }
      if (!count) continue;
      needs.set(home, required);
      selected.push(...slice);
      budget -= count;
    }
    if (needs.size < 2) return covered;
    const closed = await admitReceipts(pool, registered, admit, selected);
    for (const [home, ids] of needs) if (ids.every((id) => closed?.workflows.has(id))) covered.add(home);
    return covered;
  });
  return registered;
}

async function admitReceipts(
  pool: Pool,
  effects: RegisteredEffects,
  admit: NonNullable<RegisteredEffects['admit']>,
  envelopes: readonly Envelope[],
): Promise<AdmittedReceipts | undefined> {
  return withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      let workflows: ReadonlySet<string> | undefined;
      await admit.call(effects, client, envelopes, (ids) => {
        workflows = ids;
      });
      await client.query('COMMIT');
      if (workflows) return { [committed]: envelopes, workflows };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        discardConnection(client, rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError)));
      }
      throw error;
    }
  });
}

let worker: { stop(): Promise<void> } | undefined;

/** Start the DBOS executor. Effect handlers are already bound to their owning application pool. */
export async function launchWork(options: WorkOptions): Promise<void> {
  const pool = options.systemDatabasePool ?? new pg.Pool({ connectionString: options.databaseUrl, max: 10 });
  const client = await createWorkClient(options.databaseUrl, pool);
  try {
    DBOS.setConfig({
      name: WORK_APPLICATION,
      systemDatabaseUrl: options.databaseUrl,
      systemDatabaseSchemaName: DBOS_SCHEMA,
      systemDatabasePool: pool,
      runMigrations: false,
      logLevel: 'warn',
      ...(options.executorId === undefined ? {} : { executorID: options.executorId }),
    });
    for (const [name, parameters] of Object.entries(WORK_QUEUES)) {
      await client.registerQueue(name, parameters);
    }
    await DBOS.launch();
    worker = {
      async stop() {
        try {
          await DBOS.shutdown({ workflowCompletionTimeoutMS: 2_147_483_647 });
        } finally {
          await client.close();
          if (options.systemDatabasePool === undefined) await pool.end();
        }
      },
    };
  } catch (error) {
    try {
      if (DBOS.isInitialized()) await DBOS.shutdown({ workflowCompletionTimeoutMS: 2_147_483_647 });
    } finally {
      await client.close();
      if (options.systemDatabasePool === undefined) await pool.end();
    }
    throw error;
  }
}

export async function shutdownWork(): Promise<void> {
  await worker?.stop();
}

export type EffectsRelayProgress =
  | ProjectionProgress
  | { stage: 'prepare' | 'admit' | 'enqueue' }
  | { stage: 'failed'; name?: string; sqlState?: string };
export type EffectsRelayProbe = { partition: number; report(progress: EffectsRelayProgress): void };

/** A batch failing after enqueuing is read again and finds the workflows it started. */
export function relayEffects(
  pool: Pool,
  effects: ReturnType<typeof registerEffects>,
  partition: number,
  observe?: EffectsRelayProbe['report'],
) {
  return projectBatch(pool, {
    consumer: EFFECTS_CONSUMER,
    partition,
    ...(observe ? { observe } : {}),
    apply: async (envelopes) => {
      observe?.({ stage: 'prepare' });
      await identityOriginalPreparations.get(effects)?.(envelopes);
      const admit = effects.admit;
      let closed: AdmittedReceipts | undefined;
      if (admit && hasAdmissionSubscribers.get(admit)?.(envelopes) !== false) {
        observe?.({ stage: 'admit' });
        closed = await admitReceipts(pool, effects, admit, envelopes);
      }
      observe?.({ stage: 'enqueue' });
      await effects.enqueue(envelopes, closed);
    },
  });
}

export function effectsRelay(
  pool: Pool,
  effects: ReturnType<typeof registerEffects>,
  probe?: EffectsRelayProbe,
): Relay {
  const observe =
    probe &&
    ((progress: EffectsRelayProgress) => {
      try {
        probe.report(progress);
      } catch {
        // Probe output cannot participate in delivery.
      }
    });
  const subscribed = effects.admit && hasAdmissionSubscribers.get(effects.admit);
  const receive = receiptPages.get(effects);
  return {
    consumer: EFFECTS_CONSUMER,
    ...(subscribed &&
      !probe && {
        projectionPage: {
          unaffected: (envelopes: readonly Envelope[]) => !subscribed(envelopes),
          ...(receive && { receive: (sources: ReadonlyMap<number, readonly Envelope[]>) => receive(pool, sources) }),
        },
      }),
    ...(effects.scanPriority && { scanPriority: effects.scanPriority }),
    run(partition) {
      if (partition !== probe?.partition || !observe) return relayEffects(pool, effects, partition);
      return relayEffects(pool, effects, partition, observe).catch((error: unknown) => {
        const name = error instanceof Error && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(error.name) ? error.name : undefined;
        const code = error instanceof Error && 'code' in error ? error.code : undefined;
        observe({
          stage: 'failed',
          ...(name ? { name } : {}),
          ...(typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? { sqlState: code } : {}),
        });
        throw error;
      });
    },
  };
}
