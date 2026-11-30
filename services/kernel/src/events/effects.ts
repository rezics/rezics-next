import { DBOS } from '@dbos-inc/dbos-sdk';
import { enqueueWorkflows, isShardedSystemDatabase, prepareEnqueuedWorkflow } from '@dbos-inc/dbos-sdk/eventreceiver';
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
import scanIdentityAdmission from './scan-identity-admission.sql';
import {
  associateIdentityFxOriginal,
  isIdentityOriginalEffect,
  requireIdentityFxOriginalDispatch,
} from '../history/application/index.ts';

export { DBOS_SCHEMA } from '../work/client.ts';
export const EFFECTS_QUEUE = 'effects';
export const EFFECTS_CONSUMER = 'effects';

export type Effect = {
  name: string;
  types: string[];
  delivery?: undefined;
  queue?: typeof MEDIA_QUEUE | 'governance';
  run(event: CloudEvent): Promise<void>;
  admit?: (client: PoolClient, event: CloudEvent) => Promise<void>;
};
export type NativeEffect = {
  name: string;
  types: string[];
  delivery: 'native';
  admit(client: PoolClient, event: CloudEvent): Promise<void | 'completed'>;
  /** Handles durable generic deliveries queued before this consumer moved to native admission. */
  run?: Effect['run'];
};
type RegisteredEffect = Effect | NativeEffect;

type RegisteredEffects = {
  enqueue(envelopes: readonly Envelope[]): Promise<void>;
  admit?: (client: PoolClient, envelopes: readonly Envelope[]) => Promise<void>;
  scanPriority?: NonNullable<Relay['scanPriority']>;
};
const hasAdmissionSubscribers = new WeakMap<
  NonNullable<RegisteredEffects['admit']>,
  (envelopes: readonly Envelope[]) => boolean
>();
const installedEffects = new WeakMap<
  RegisteredEffects,
  {
    enqueue: RegisteredEffects['enqueue'];
    admit: NonNullable<RegisteredEffects['admit']>;
    usesPool(candidate: Pool): boolean;
    admitToQueue: NonNullable<RegisteredEffects['admit']>;
    prepareOriginals(envelopes: readonly Envelope[]): Promise<void>;
    enqueueAdmitted(envelopes: readonly Envelope[]): Promise<void>;
    noEffects(envelopes: readonly Envelope[]): boolean;
  }
>();

type WorkOptions = { databaseUrl: string; executorId?: string; systemDatabasePool?: Pool };

export function effectWorkflowId(envelope: Envelope, eventSeq: number, name: string): string {
  return `fx:${envelope.epoch}:${envelope.partition}:${envelope.position}:${eventSeq}:${name}`;
}

let compatibilityPool: Pool | undefined;

export function registerEffects(effects: RegisteredEffect[], pool?: Pool): RegisteredEffects {
  const byName = new Map<string, RegisteredEffect>();
  const subscribers = new Map<string, RegisteredEffect[]>();
  for (const effect of effects) {
    if (!/^[a-z][a-z0-9_]{0,62}$/.test(effect.name)) throw new RangeError(`Invalid effect name: ${effect.name}`);
    if (byName.has(effect.name)) throw new RangeError(`Duplicate effect name: ${effect.name}`);
    byName.set(effect.name, effect);
    for (const type of new Set(effect.types)) {
      if (type === 'com.rezics.history.minimized.v1') throw new TypeError('A minimized marker has no effect consumers');
      if (!lookupEventType(type)) throw new RangeError(`Unknown event type for effect ${effect.name}: ${type}`);
      const registered = subscribers.get(type) ?? [];
      if (registered.length === 32) throw new TypeError('History effect fanout exceeds 32 consumers');
      registered.push(effect);
      subscribers.set(type, registered);
    }
  }

  const runEffect = DBOS.registerStep(
    async (name: string, event: CloudEvent) => {
      const effect = byName.get(name);
      if (!effect?.run) throw new Error('Unknown durable effect');
      if (isIdentityOriginalEffect(effect, event)) {
        const selected = pool ?? compatibilityPool;
        if (!selected) throw new Error('Identity original requires the actual work Pool');
        requireIdentityFxOriginalDispatch(effect, selected);
      }
      await effect.run(event);
      const selected = pool ?? compatibilityPool;
      if (selected && !ERASURE_LOCATOR_EFFECTS.has(name))
        await selected.query(
          "UPDATE core.history_event_consumer SET state='completed' WHERE workflow_id=$1 AND state='open'",
          [DBOS.workflowID],
        );
    },
    { name: 'effect.run', retriesAllowed: true, intervalSeconds: 1, backoffRate: 2, maxAttempts: 10 },
  );
  const locatorPool = () => {
    const selected = pool ?? compatibilityPool;
    if (!selected) throw new Error('Locator effects require the work database pool');
    return selected;
  };
  const done = DBOS.registerStep(
    async (workflowId: string) => {
      await completeLocatorWork(locatorPool(), workflowId);
    },
    { name: 'effect.locator.done', retriesAllowed: true, maxAttempts: 10 },
  );
  const workflow = DBOS.registerWorkflow(
    async (name: string, event: CloudEvent) => {
      await runEffect(name, event);
      if (ERASURE_LOCATOR_EFFECTS.has(name)) await done(DBOS.workflowID!);
    },
    { name: 'effect' },
  );

  const admit = async (client: PoolClient, envelopes: readonly Envelope[], openLocators = false) => {
    const orderedEnvelopes = envelopes
      .map((envelope, index) => ({ envelope, index }))
      .sort((left, right) => {
        if (left.envelope.position < right.envelope.position) return -1;
        if (left.envelope.position > right.envelope.position) return 1;
        return left.index - right.index;
      });
    const locators: { workflow_id: string; effect: string }[] = [];
    const admissions: {
      partition_no: number;
      position: string;
      event_seq: number;
      consumer: string;
      workflow_id: string;
    }[] = [];
    const insertAdmissions = async () => {
      if (!admissions.length) return;
      await client.query(
        `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
         SELECT partition_no,position,event_seq,consumer,workflow_id
         FROM jsonb_to_recordset($1::jsonb) AS a(partition_no integer,position bigint,event_seq integer,consumer text,workflow_id text)
         ON CONFLICT DO NOTHING`,
        [JSON.stringify(admissions)],
      );
      admissions.length = 0;
    };
    for (const { envelope } of orderedEnvelopes) {
      for (const [eventSeq, event] of envelope.events.entries()) {
        for (const effect of subscribers.get(event.type) ?? []) {
          const workflowId = effectWorkflowId(envelope, eventSeq, effect.name);
          if (openLocators && effect.delivery !== 'native' && ERASURE_LOCATOR_EFFECTS.has(effect.name))
            locators.push({ workflow_id: workflowId, effect: effect.name });
          admissions.push({
            partition_no: envelope.partition,
            position: envelope.position.toString(),
            event_seq: eventSeq,
            consumer: effect.name,
            workflow_id: workflowId,
          });
          // An owner hook can observe its own admission and preceding consumers only.
          if (effect.admit || admissions.length === 64) await insertAdmissions();
          const disposition = await effect.admit?.(client, event);
          if (effect.delivery === 'native')
            await client.query(
              `UPDATE core.history_event_consumer SET state=$5
                 WHERE partition_no=$1 AND position=$2 AND event_seq=$3 AND consumer=$4 AND state='open'`,
              [envelope.partition, envelope.position.toString(), eventSeq, effect.name, disposition ?? 'transferred'],
            );
        }
      }
    }
    await insertAdmissions();
    if (locators.length) await openLocatorWork(client, locators);
  };

  // Independent native source and receiving commands finish before the generic consumer
  // transaction opens. Neither a consumer state nor a child receipt issues this association.
  const durableEffects = [...byName.values()].filter((effect) => effect.delivery !== 'native');
  const prepareIdentityOriginals = async (envelopes: readonly Envelope[]) => {
    for (const envelope of envelopes)
      for (const [eventSeq, event] of envelope.events.entries()) {
        for (const effect of durableEffects)
          if (isIdentityOriginalEffect(effect, event)) {
            await associateIdentityFxOriginal(
              effect,
              locatorPool(),
              envelope,
              eventSeq,
              effectWorkflowId(envelope, eventSeq, effect.name),
            );
          }
      }
  };

  async function enqueue(envelopes: readonly Envelope[], admitted: boolean) {
    // Direct enqueuers converge on the same durable original too.
    if (!admitted) await prepareIdentityOriginals(envelopes);
    const partitions = new Map<
      number,
      Array<{ envelope: Envelope; eventSeq: number; event: CloudEvent; effect: Effect }>
    >();
    for (const envelope of envelopes) {
      for (const [eventSeq, event] of envelope.events.entries()) {
        for (const effect of subscribers.get(event.type) ?? []) {
          if (effect.delivery !== 'native') {
            const jobs = partitions.get(envelope.partition) ?? [];
            jobs.push({ envelope, eventSeq, event, effect });
            partitions.set(envelope.partition, jobs);
          }
        }
      }
    }
    if (!admitted) {
      const locatorRows = [...partitions.values()].flatMap((jobs) =>
        jobs
          .filter(({ effect }) => ERASURE_LOCATOR_EFFECTS.has(effect.name))
          .map(({ envelope, eventSeq, effect }) => ({
            workflow_id: effectWorkflowId(envelope, eventSeq, effect.name),
            effect: effect.name,
          })),
      );
      if (locatorRows.length > 0) {
        await openLocatorWork(locatorPool(), locatorRows);
      }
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
        // The native outbox is a DBOS event receiver. The receiver API serializes the
        // normal arguments, preserves per-key order and deduplicates the original IDs.
        // A checkpoint still waits for every SDK transaction in the page to commit.
        const batch =
          admitted &&
          !DBOS.isWithinWorkflow() &&
          !DBOS.authenticatedUser &&
          !DBOS.assumedRole &&
          !DBOS.authenticatedRoles.length &&
          !isShardedSystemDatabase();
        let pending: Awaited<ReturnType<typeof prepareEnqueuedWorkflow>>[] = [];
        for (const { envelope, eventSeq, event, effect } of jobs) {
          if (isIdentityOriginalEffect(effect, event)) requireIdentityFxOriginalDispatch(effect, locatorPool());
          const queue = ERASURE_LOCATOR_EFFECTS.has(effect.name)
            ? LOCATOR_EFFECTS_QUEUE
            : (effect.queue ?? EFFECTS_QUEUE);
          const workflowID = effectWorkflowId(envelope, eventSeq, effect.name);
          const queuePartitionKey = queue === 'governance' ? undefined : `${effect.name}:${partition}`;
          if (batch) {
            pending.push(
              await prepareEnqueuedWorkflow(workflow, [effect.name, event], {
                workflowID,
                queueName: queue,
                ...(queuePartitionKey !== undefined && { queuePartitionKey }),
              }),
            );
            if (pending.length === 64) {
              await enqueueWorkflows(pending);
              pending = [];
            }
            continue;
          }
          await DBOS.startWorkflow(workflow, {
            workflowID,
            workflowIDReusePolicy: 'return-existing',
            queueName: queue,
            ...(queuePartitionKey && { enqueueOptions: { queuePartitionKey } }),
          })(effect.name, event);
        }
        if (pending.length) await enqueueWorkflows(pending);
      }),
    );
  }

  const registered: RegisteredEffects = {
    admit,
    ...(subscribers
      .get(IDENTITY_EPOCH_ADMITTED)
      ?.some((effect) => effect.delivery !== 'native' && effect.queue === 'governance') && {
      scanPriority: (client: PoolClient) => scanIdentityAdmission.run(client, { consumer: EFFECTS_CONSUMER }),
    }),
    enqueue: (envelopes) => enqueue(envelopes, false),
  };
  hasAdmissionSubscribers.set(admit, (envelopes) =>
    envelopes.some((envelope) => envelope.events.some((event) => subscribers.has(event.type))),
  );
  installedEffects.set(registered, {
    enqueue: registered.enqueue,
    admit,
    usesPool: (candidate) => candidate === (pool ?? compatibilityPool),
    admitToQueue: (client, envelopes) => admit(client, envelopes, true),
    prepareOriginals: prepareIdentityOriginals,
    enqueueAdmitted: (envelopes) => enqueue(envelopes, true),
    noEffects: (envelopes) =>
      envelopes.every((envelope) =>
        envelope.events.every(
          (event) =>
            !subscribers.has(event.type) && !durableEffects.some((effect) => isIdentityOriginalEffect(effect, event)),
        ),
      ),
  });
  return registered;
}

let worker: { stop(): Promise<void> } | undefined;

/** Compatibility for tests that register effects before launching the shared executor. */
export async function launchWork(options: WorkOptions): Promise<void> {
  const pool = options.systemDatabasePool ?? new pg.Pool({ connectionString: options.databaseUrl, max: 10 });
  compatibilityPool = pool;
  const client = await createWorkClient(options.databaseUrl, pool);
  try {
    DBOS.setConfig({
      name: WORK_APPLICATION,
      systemDatabaseUrl: options.databaseUrl,
      systemDatabaseSchemaName: DBOS_SCHEMA,
      systemDatabasePool: pool,
      systemDatabasePoolSize: pool.options.max,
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
  const installed = installedEffects.get(effects);
  const native =
    installed && installed.enqueue === effects.enqueue && installed.admit === effects.admit ? installed : undefined;
  const sharedAdmission = native?.usesPool(pool) ? native : undefined;
  return projectBatch(pool, {
    consumer: EFFECTS_CONSUMER,
    partition,
    ...(native ? { noEffects: native.noEffects, classifyBeforeLock: true } : {}),
    ...(observe ? { observe } : {}),
    apply: async (envelopes) => {
      observe?.({ stage: 'prepare' });
      await installed?.prepareOriginals(envelopes);
      const admit = effects.admit;
      if (admit && hasAdmissionSubscribers.get(admit)?.(envelopes) !== false) {
        observe?.({ stage: 'admit' });
        await withConnection(pool, async (client) => {
          await client.query('BEGIN');
          try {
            if (sharedAdmission) await sharedAdmission.admitToQueue(client, envelopes);
            else await admit.call(effects, client, envelopes);
            await client.query('COMMIT');
          } catch (error) {
            try {
              await client.query('ROLLBACK');
            } catch (rollbackError) {
              discardConnection(
                client,
                rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError)),
              );
            }
            throw error;
          }
        });
      }
      observe?.({ stage: 'enqueue' });
      if (sharedAdmission) await sharedAdmission.enqueueAdmitted(envelopes);
      else await effects.enqueue(envelopes);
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
  return {
    consumer: EFFECTS_CONSUMER,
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
