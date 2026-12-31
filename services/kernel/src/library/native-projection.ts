import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { lookupEventType } from '../events/catalogue.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import type { EffectSlot } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { workStepDeadline } from './collection-command-work.ts';
import admit from './native-projection-admit.sql';
import claim from './native-projection-claim.sql';
import finish from './native-projection-finish.sql';
import open from './native-projection-open.sql';
import retry from './native-projection-retry.sql';

export type ProjectionPage = (renew: () => Promise<void>) => Promise<boolean>;
type Projection = {
  name: string;
  types: string[];
  run(event: CloudEvent, renew?: () => Promise<void>): Promise<void>;
  retry?: Pick<typeof COMMAND_STEP_RETRIES, 'maxAttempts' | 'intervalSeconds' | 'backoffRate' | 'shouldRetry'>;
  /** Return true after committing one page to continue the same event on the next turn. */
  start?(event: CloudEvent): ProjectionPage;
};

function identity(event: CloudEvent) {
  return {
    event_id: event.id,
    type: event.type,
    subject: event.subject ?? null,
    time: event.time,
    data: jsonParameter(event.data),
  };
}

/** Events calls this only for a newly inserted receipt in its own transaction.
 * No recovery scan can convert an old open SDK delivery into a native one. */
async function reserve(client: PoolClient, effect: Projection, event: CloudEvent, slot?: EffectSlot) {
  if (!slot) throw new Error('Missing Library projection slot');
  const { envelope, eventSeq, workflowId } = slot;
  const { partition, epoch, position, events } = envelope;
  if (
    !isDeepStrictEqual(events[eventSeq], event) ||
    !effect.types.includes(event.type) ||
    workflowId !== effectWorkflowId(envelope, eventSeq, effect.name) ||
    event.source !== `urn:rezics:log:${partition}.${epoch}` ||
    event.sequence !== position.toString().padStart(19, '0') ||
    event.specversion !== '1.0' ||
    event.datacontenttype !== 'application/json'
  )
    throw new Error('Invalid Library projection slot');
  const queued = await nativeSourceQuery(
    client,
    admit,
    {
      partition_no: partition,
      epoch,
      position,
      event_seq: eventSeq,
      event_count: events.length,
      consumer: effect.name,
      workflow_id: workflowId,
      ...identity(event),
    },
    'compiled',
  );
  if (!queued) throw new Error('Library projection has no fresh source receipt');
}

class ProjectionLeaseLost extends Error {}

async function lease(pool: Pool, effect: Projection, signal: AbortSignal) {
  const execute = <T>(run: (client: PoolClient) => Promise<T>) =>
    withBoundedCommandConnection(pool, workStepDeadline(), run);
  const consumer = effect.name;
  const job = await execute((client) => claim.run(client, { consumer }));
  if (!job) return;
  if (!job.attempt) throw new Error('Missing Library projection attempt');
  const { partition_no, event_seq, epoch, attempt } = job;
  const position = BigInt(job.position);
  const address = {
    partition_no,
    consumer,
    position,
    event_seq,
    epoch,
    attempt,
    workflow_id: effectWorkflowId({ partition: partition_no, epoch, position }, event_seq, consumer),
  };
  let event: CloudEvent | undefined;
  let page: ProjectionPage | undefined;
  let complete = false;

  async function renew() {
    signal.throwIfAborted();
    const source = await execute((client) => open.run(client, address));
    if (
      !source?.id ||
      !source.time ||
      !source.type ||
      !effect.types.includes(source.type) ||
      !lookupEventType(source.type)?.Check(source.data)
    )
      throw new ProjectionLeaseLost('Missing Library projection original');
    const current: CloudEvent = {
      specversion: '1.0',
      datacontenttype: 'application/json',
      id: source.id,
      type: source.type,
      source: `urn:rezics:log:${partition_no}.${epoch}`,
      sequence: position.toString().padStart(19, '0'),
      ...(source.subject === null ? {} : { subject: source.subject }),
      time: source.time,
      data: source.data,
    };
    if (event && !isDeepStrictEqual(event, current)) throw new ProjectionLeaseLost('Library projection changed');
    event ??= current;
  }
  return {
    async step() {
      await renew();
      if (!complete) {
        if (effect.start) {
          page ??= effect.start(event!);
          if (await page(renew)) return true;
        } else await effect.run(event!, renew);
        complete = true;
      }
      const settled = await execute((client) => finish.run(client, { ...address, ...identity(event!) }));
      if (!settled) throw new ProjectionLeaseLost('Library projection could not settle its receipt');
      return false;
    },
    retain(error: unknown) {
      return (page !== undefined || complete) && !(error instanceof ProjectionLeaseLost);
    },
    async release(stopping: boolean) {
      await execute((client) => retry.run(client, { partition_no, consumer, attempt, stopping }));
    },
  };
}

function service(context: WorkContext, effect: Projection) {
  const controller = new AbortController();
  const policy = effect.retry ?? COMMAND_STEP_RETRIES;
  type Running = { current: NonNullable<Awaited<ReturnType<typeof lease>>>; failures: number; retryAt: number };
  const retained = new Set<Running>();
  let preferClaim = true;
  const worker = startPageService(context.pool, { consumer: effect.name, activeMs: 0, idleMs: 250 }, async () => {
    // One page per turn. A failed page retains its own cursor during backoff.
    // Other partitions can progress within the existing effect concurrency bound.
    let active = [...retained].find(({ retryAt }) => retryAt <= Date.now());
    if ((!active || preferClaim) && retained.size < context.queues.effects.workerConcurrency) {
      const current = await lease(context.pool, effect, controller.signal);
      if (current) active = { current, failures: 0, retryAt: 0 };
    }
    if (!active) return false;
    // Rotate retained cursors and alternate them with new claims.
    preferClaim = retained.delete(active);
    try {
      if (await active.current.step()) retained.add({ current: active.current, failures: 0, retryAt: 0 });
    } catch (error) {
      if (controller.signal.aborted) {
        retained.add(active);
        return false;
      }
      if (active.current.retain(error) && policy.shouldRetry(error) && ++active.failures < policy.maxAttempts) {
        active.retryAt = Date.now() + 1000 * policy.intervalSeconds * policy.backoffRate ** (active.failures - 1);
        retained.add(active);
      } else await active.current.release(false);
      throw error;
    }
    return true;
  });
  return {
    async stop() {
      controller.abort();
      await worker.stop();
      await Promise.all([...retained].map(({ current }) => current.release(true)));
      retained.clear();
    },
  };
}

export function registerLibraryProjection(context: WorkContext, effect: Projection): void {
  if (!context.addNativeEffects) throw new Error('Library projections require native effect admission');
  context.addNativeEffects([
    {
      name: effect.name,
      types: effect.types,
      delivery: 'native',
      deferCompletion: true,
      admit: (client, event, slot?: EffectSlot) => reserve(client, effect, event, slot),
      run: (event) => effect.run(event),
    },
  ]);
  if (!context.drainOriginals) context.addService(() => service(context, effect));
}
