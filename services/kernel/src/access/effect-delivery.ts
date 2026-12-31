import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import { lookupEventType } from '../events/catalogue.ts';
import type { Effect, NativeEffect } from '../events/effects.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import admit from './effect-delivery-admit.sql';
import claim from './effect-delivery-claim.sql';
import lock from './effect-delivery-lock.sql';
import complete from './effect-delivery-complete.sql';
import retry from './effect-delivery-retry.sql';
import release from './effect-delivery-release.sql';

type Receiver = Pick<Effect, 'types' | 'run'> & { name: 'account_agent' | 'suspension_auth' };

function requireSource(value: unknown): asserts value {
  if (!value) throw new Error('Missing original Access effect delivery');
}

/** Only the relay's fresh receipt transaction can hand over an original.
 * Older SDK deliveries keep their existing identity and payload custody. */
export function createAccessDelivery(receiver: Receiver): NativeEffect & Receiver {
  return {
    ...receiver,
    delivery: 'native',
    deferCompletion: true,
    async admit(client, event, slot) {
      requireSource(slot);
      const { envelope, eventSeq, workflowId } = slot;
      requireSource(
        envelope.events[eventSeq] === event &&
          receiver.types.includes(event.type) &&
          workflowId === effectWorkflowId(envelope, eventSeq, receiver.name),
      );
      const values = nativeQueryValues(admit, {
        partition_no: envelope.partition,
        position: envelope.position,
        event_seq: eventSeq,
        consumer: receiver.name,
        workflow_id: workflowId,
        epoch: envelope.epoch,
        event_type: event.type,
        event_id: event.id,
      });
      requireSource((await client.query(admit.sql, values)).rowCount === 1);
    },
  };
}

type Job = NonNullable<Awaited<ReturnType<typeof claim.run>>>;

async function settle(pool: Pool, consumer: string, job: Job, success: boolean) {
  const { partition, position, eventSeq, lease, workflowId } = job;
  requireSource(lease);
  const home = { consumer, partition_no: partition };
  const key = { ...home, position, event_seq: eventSeq };
  await withConnection(pool, async (client) => {
    await beginTransaction(client, client, 'BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      // Like admission, take the History locks before the scheduler lock.
      // A lost lease rolls back the receipt and any consumer invalidations.
      let changes: number | null;
      if (success) {
        requireSource(workflowId);
        const values = nativeQueryValues(complete, { ...key, workflow_id: workflowId });
        changes = (await client.query(complete.sql, values)).rowCount;
      } else {
        changes = (await client.query(retry.sql, nativeQueryValues(retry, key))).rowCount;
      }
      if (!(await lock.run(client, { ...home, lease }))) return rollbackTransaction(client);
      requireSource(changes === 1);
      await release.run(client, home);
      await client.query('COMMIT');
    } catch (error) {
      await rollbackTransaction(client);
      throw error;
    }
  });
}

/** Claim a single slot, then release the checkout before touching Auth or
 * Semantic. A lost reply leaves an open receipt with a finite lease. */
export async function deliverAccessEffect(pool: Pool, receiver: Receiver) {
  const job = await claim.run(pool, { consumer: receiver.name });
  if (!job) return false;
  try {
    const { epoch, partition, position, eventSeq, id, type, subject, time, data } = job;
    requireSource(
      epoch &&
        epoch > 0 &&
        id &&
        type &&
        time &&
        receiver.types.includes(type) &&
        job.workflowId === effectWorkflowId({ epoch, partition, position }, eventSeq, receiver.name) &&
        lookupEventType(type)?.Check(data),
    );
    await receiver.run({
      specversion: '1.0',
      datacontenttype: 'application/json',
      id,
      type,
      time,
      data,
      ...(subject === null ? {} : { subject }),
      source: `urn:rezics:log:${partition}.${epoch}`,
      sequence: position.toString().padStart(19, '0'),
    });
  } catch (error) {
    await settle(pool, receiver.name, job, false);
    throw error;
  }
  await settle(pool, receiver.name, job, true);
  return true;
}

export function registerAccessDelivery(context: WorkContext, delivery: NativeEffect & Receiver) {
  context.addNativeEffects?.([delivery]);
  context.addService(() =>
    startPageService(context.pool, { consumer: delivery.name, activeMs: 0, idleMs: 250, retryMs: 100 }, () =>
      deliverAccessEffect(context.pool, delivery),
    ),
  );
}
