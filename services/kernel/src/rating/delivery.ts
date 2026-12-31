import type { Pool, PoolClient } from 'pg';
import { jsonObjectParameter, jsonParameter } from '../database/json.ts';
import {
  beginTransaction,
  rollbackTransaction,
  withBoundedCommandConnection,
  withBoundedReadConnection,
} from '../database/pool.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import type { Effect, EffectSlot, NativeEffect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { deadlineFor } from '../request/deadline.ts';
import admit from './delivery-admit.sql';
import claim from './delivery-claim.sql';
import read from './delivery-head.sql';
import lock from './delivery-lock.sql';
import save from './delivery-save.sql';

export type RatingDelivery = Pick<Effect, 'name' | 'types' | 'admit'> & {
  advance(
    event: CloudEvent,
    progress: unknown,
    turn: { eventSeq: number; lease: string },
  ): Promise<{
    done: boolean;
    progress: object | null;
  }>;
};

export function singleRatingDelivery(effect: Effect): RatingDelivery {
  return {
    name: effect.name,
    types: effect.types,
    ...(effect.admit && { admit: effect.admit }),
    async advance(event, progress) {
      if (progress !== null) throw new Error('Unexpected Rating delivery progress');
      await effect.run(event);
      return { done: true, progress: null };
    },
  };
}

export async function admitRatingDelivery(client: PoolClient, event: CloudEvent, consumer: string, slot: EffectSlot) {
  const { envelope, eventSeq, workflowId } = slot;
  const original = envelope.events[eventSeq];
  if (
    !original ||
    original.id !== event.id ||
    original.type !== event.type ||
    event.source !== `urn:rezics:log:${envelope.partition}.${envelope.epoch}` ||
    event.sequence !== envelope.position.toString().padStart(19, '0') ||
    workflowId !== effectWorkflowId(envelope, eventSeq, consumer)
  )
    throw new TypeError('Invalid Rating delivery slot');
  const result = await admit.run(client, {
    partition_no: envelope.partition,
    source_position: envelope.position.toString(),
    event_seq: eventSeq,
    consumer,
    workflow_id: workflowId,
    epoch: envelope.epoch,
    event_id: event.id,
    event_type: event.type,
    event_time: event.time,
    subject: event.subject ?? null,
    payload: jsonParameter(event.data),
  });
  if (!result?.admitted) throw new Error('Missing fresh Rating delivery original');
}

export function nativeRatingEffect(delivery: RatingDelivery): NativeEffect {
  return {
    name: delivery.name,
    types: delivery.types,
    delivery: 'native',
    deferCompletion: true,
    async admit(client, event, slot?: EffectSlot) {
      if (!slot || !delivery.types.includes(event.type)) throw new TypeError('Missing Rating delivery slot');
      await admitRatingDelivery(client, event, delivery.name, slot);
      await delivery.admit?.(client, event);
    },
  };
}

// One head per partition and consumer. A lease schedules a retry, never
// proves completion. Domain commands use their own receipts and own pool
// checkouts, including after a crash between a native write and its checkpoint.
export async function advanceDeliveryPage(pool: Pool, deliveries: readonly RatingDelivery[]): Promise<boolean> {
  const lane = await withBoundedCommandConnection(pool, deadlineFor(15_000), (client) => claim.run(client));
  if (!lane) return false;
  const delivery = deliveries.find(({ name }) => name === lane.consumer);
  const { partition_no: partition, lease } = lane;
  if (!delivery || !lease) throw new Error('Unavailable Rating delivery consumer');
  const key = { partition_no: partition, consumer: delivery.name, lease };
  const head = await withBoundedReadConnection(pool, deadlineFor(15_000), (client) => read.run(client, key));
  if (
    !head ||
    !head.time ||
    !delivery.types.includes(head.type) ||
    head.workflowId !==
      effectWorkflowId({ partition, epoch: head.epoch, position: BigInt(head.position) }, head.eventSeq, delivery.name)
  )
    throw new Error('Unavailable Rating delivery original');
  const page = await delivery.advance(
    {
      specversion: '1.0',
      id: head.id,
      source: `urn:rezics:log:${partition}.${head.epoch}`,
      type: head.type,
      ...(head.subject === null ? {} : { subject: head.subject }),
      time: head.time,
      datacontenttype: 'application/json',
      sequence: head.position.padStart(19, '0'),
      data: head.data,
    },
    head.progress,
    { eventSeq: head.eventSeq, lease },
  );
  if (page.done !== (page.progress === null)) throw new Error('Invalid Rating delivery checkpoint');
  const progress = jsonObjectParameter(page.progress ?? {});
  await withBoundedCommandConnection(pool, deadlineFor(15_000), async (client) => {
    await beginTransaction(client, client, 'BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      const current = await lock.run(client, key);
      if (!current?.acquired) throw new Error('Rating delivery lease changed');
      const saved = await save.run(client, {
        ...key,
        source_position: head.position,
        event_seq: head.eventSeq,
        epoch: head.epoch,
        event_id: head.id,
        workflow_id: head.workflowId,
        done: page.done,
        progress,
      });
      if (!saved?.saved) throw new Error('Rating delivery original changed');
      await client.query('COMMIT');
    } catch (error) {
      await rollbackTransaction(client);
      throw error;
    }
  });
  return true;
}
