import type { Pool, PoolClient } from 'pg';
import { accountEventTypes } from './account-events.ts';
import { effectWorkflowId } from './effect-workflow-id.ts';
import { projectBatch, type CloudEvent, type Envelope } from './log.ts';
import { createRelayDiscovery } from './relay-discovery.ts';
import complete from './platform-effect-complete.sql';
import observed from './platform-effect-observed.sql';

type AccountEffects = {
  handles(event: CloudEvent): boolean;
  receive(
    envelope: Envelope,
    prior: ReadonlySet<string>,
    record: (tx: PoolClient, owner: string) => Promise<void>,
  ): Promise<boolean>;
};

function requireSource(value: unknown): asserts value {
  if (!value) throw new Error('Platform effect source or receiving proof unavailable');
}

async function record(tx: PoolClient, envelope: Envelope, consumer: string) {
  const id = effectWorkflowId(envelope, 0, consumer);
  const saved = await complete.run(tx, {
    partition_no: envelope.partition,
    position: envelope.position,
    consumer,
    workflow_id: id,
  });
  requireSource(saved?.received);
}

/** No Kernel executor runs here. Consume only the installed Account producer
 * set, including during recovery where a wider catalogue may be loaded. */
export function createPlatformEffectsStep(pool: Pool, account: AccountEffects) {
  const discover = createRelayDiscovery(pool);
  const types = new Set([...Object.keys(accountEventTypes()), 'com.rezics.history.minimized.v1']);
  let pending: number[] = [];
  async function apply(envelopes: readonly Envelope[]) {
    const first = envelopes[0]!;
    const partition = first.partition;
    const next = envelopes.findIndex(({ events }) =>
      events.some((event) => !types.has(event.type) || account.handles(event)),
    );
    const length = next < 0 ? envelopes.length : Math.max(1, next);
    const receipts = await observed.run(pool, {
      partition_no: partition,
      first: first.position,
      last: envelopes[length - 1]!.position,
    });
    if (next !== 0) {
      const prefix = receipts[0] ? Number(receipts[0].position - first.position) : length;
      requireSource(prefix > 0);
      return { appliedEnvelopes: prefix };
    }
    requireSource(account.handles(first.events[0]!) && first.events.every((event) => types.has(event.type)));
    const prior = new Set<string>();
    for (const row of receipts) {
      requireSource(
        row.event_seq === 0 &&
          row.state === 'completed' &&
          row.coordinate_only &&
          row.workflow_id === effectWorkflowId(first, 0, row.consumer),
      );
      prior.add(row.consumer);
    }
    const done = await account.receive(first, prior, (tx, name) => record(tx, first, name));
    return { appliedEnvelopes: done ? 1 : 0 };
  }

  return async () => {
    if (!pending.length) {
      const homes = (await discover(['effects'])).get('effects')!;
      pending = homes.map((home) => home.partition_no).reverse();
    }
    // Retire the scheduling hint before attempting the home. A damaged
    // envelope cannot starve other homes or move its own checkpoint.
    const partition = pending.pop();
    if (partition === undefined) return false;
    const result = await projectBatch(pool, { partition, consumer: 'effects', envelopes: 32, apply });
    if (result.status === 'stopped' && result.envelopes === 0)
      throw new Error('Platform effects stopped at an invalid source envelope');
    return result.status !== 'busy' && result.envelopes > 0;
  };
}
