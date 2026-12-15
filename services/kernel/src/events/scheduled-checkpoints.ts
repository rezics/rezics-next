import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import { withConnection } from '../database/pool.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import advanceReady from './advance-ready-checkpoint.sql';
import advance from './advance-scheduled-checkpoints.sql';

type Home = { partition: number; consumer: string };
type Checkpoint = Home & {
  previous: { epoch: number | null; position: bigint };
  next: { epoch: number; position: bigint };
  maintenance?: { event: string; limit: number };
};

const scheduler = new AsyncLocalStorage<{ pool: Pool; consumer?: string | undefined }>();
const key = (partition: number, consumer: string) => `${partition}:${consumer}`;

function compareCheckpoints(client: PoolClient, inputs: readonly Checkpoint[]) {
  const only = inputs.length === 1 ? inputs[0] : undefined;
  if (only && !only.maintenance) {
    const writer = preparedStatementClient(client, advanceReady['~standard'].query.text, 'events_ready_checkpoint_v1');
    return advanceReady.run(writer, {
      partition_no: only.partition,
      consumer: only.consumer,
      expected_epoch: only.previous.epoch ?? -1,
      expected_position: only.previous.position,
      next_epoch: only.next.epoch,
      next_position: only.next.position,
    });
  }
  const writer = preparedStatementClient(client, advance['~standard'].query.text, 'events_scheduled_checkpoint_v2');
  return advance.run(writer, {
    partitions: inputs.map((item) => item.partition),
    consumers: inputs.map((item) => item.consumer),
    expected_epochs: inputs.map((item) => item.previous.epoch ?? -1),
    expected_positions: inputs.map((item) => item.previous.position),
    next_epochs: inputs.map((item) => item.next.epoch),
    next_positions: inputs.map((item) => item.next.position),
    maintenance_events: inputs.map((item) => item.maintenance?.event ?? ''),
    maintenance_limits: inputs.map((item) => item.maintenance?.limit ?? 0),
  });
}

/** Commit an unaffected snapshot on its existing checkout if the checkpoint is still available. */
export async function tryAdvanceCheckpoint(client: PoolClient, input: Checkpoint): Promise<boolean> {
  return (await compareCheckpoints(client, [input])).length > 0;
}

export function withScheduledRelay<T>(pool: Pool, run: () => Promise<T>, consumer?: string): Promise<T> {
  return scheduler.run({ pool, consumer }, run);
}

/** Diagnostic label only. Nested work never acquires admission from a name. */
export function scheduledConsumer() {
  return scheduler.getStore()?.consumer;
}

export function isScheduledRelay(pool: Pool): boolean {
  return scheduler.getStore()?.pool === pool;
}

/** Consumer checkpoints on one partition share a freshness row. Keeping each
 * transaction on that partition prevents reverse-order locks on other homes. */
function scheduledRelayBatch<Input extends Checkpoint, Result>(
  maximum: number,
  run: (pool: Pool, inputs: readonly Input[]) => Promise<readonly Result[]>,
) {
  type Participant = { input: Input; resolve(result: Result): void; reject(error: unknown): void };
  type Batch = Map<string, Participant>;
  type Queue = { batches: Batch[]; active: boolean; timer?: ReturnType<typeof setTimeout> };
  const pending = new WeakMap<Pool, Map<number, Queue>>();

  async function drain(pool: Pool, partition: number, queue: Queue) {
    if (queue.active) return;
    queue.active = true;
    clearTimeout(queue.timer);
    let batch: Batch | undefined;
    while ((batch = queue.batches.shift())) {
      const participants = [...batch.values()];
      try {
        const results = await run(
          pool,
          participants.map(({ input }) => input),
        );
        if (results.length !== participants.length) throw new Error('Missing scheduled relay result');
        for (const [i, participant] of participants.entries()) participant.resolve(results[i]!);
      } catch (error) {
        for (const participant of participants) participant.reject(error);
      }
    }
    pending.get(pool)!.delete(partition);
  }

  return (pool: Pool, input: Input): Promise<Result> | undefined => {
    if (!isScheduledRelay(pool)) return undefined;
    let homes = pending.get(pool);
    if (!homes) {
      homes = new Map();
      pending.set(pool, homes);
    }
    const { partition, consumer } = input;
    let queue = homes.get(partition);
    if (!queue) {
      queue = { batches: [], active: false };
      homes.set(partition, queue);
    }
    const home = queue;
    let batch = home.batches.at(-1);
    // Two CAS attempts by the same consumer require independently ordered results.
    if (!batch || batch.size === maximum || batch.has(consumer)) {
      batch = new Map();
      home.batches.push(batch);
    }
    const target = batch;
    const result = new Promise<Result>((resolve, reject) => target.set(consumer, { input, resolve, reject }));
    if (!home.active) {
      if (home.batches.length > 1 || target.size === maximum) void drain(pool, partition, home);
      else if (target.size === 1) {
        // Applied writers already waited for the external effect. Share this turn
        // with ready peers, then release the grant as soon as the native CAS returns.
        if (input.maintenance) queueMicrotask(() => void drain(pool, partition, home));
        else home.timer = setTimeout(() => void drain(pool, partition, home), 1);
      }
    }
    return result;
  };
}

/** Applied projections retain independent epoch/position CAS results in this shared autocommit. */
const scheduleCheckpoint = scheduledRelayBatch<Checkpoint, bigint | undefined>(32, async (pool, inputs) => {
  const rows = await withConnection(pool, (client) => compareCheckpoints(client, inputs));
  const advanced = new Map(rows.map((row) => [key(row.partition_no, row.consumer), row.position]));
  return inputs.map((item) => advanced.get(key(item.partition, item.consumer)));
});

export function advanceScheduledCheckpoint(pool: Pool, input: Checkpoint) {
  return scheduleCheckpoint(pool, input)?.then((position) => position !== undefined);
}

export function advanceProjectedCheckpoint(pool: Pool, input: Checkpoint) {
  return (
    scheduleCheckpoint(pool, input) ??
    withConnection(pool, async (client) => (await compareCheckpoints(client, [input]))[0]?.position)
  );
}
