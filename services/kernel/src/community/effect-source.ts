import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import type { Effect, NativeEffect } from '../events/effects.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import { completeLocatorWork, openLocatorWork } from './domain-ports.ts';
import admitSource from './effect-admit.sql';
import completeSource from './effect-complete.sql';
import readSource from './effect-source.sql';
import wake from './worker-wake.sql';

const partyLocator = 'community_party_locator';

/** Only the relay sees a fresh receipt. A replay cannot adopt an earlier
 * payload-bearing delivery, even if the earlier process never acknowledged it. */
export function nativeCommunityEffect(effect: Effect): NativeEffect {
  return {
    name: effect.name,
    types: effect.types,
    delivery: 'native',
    deferCompletion: true,
    run: effect.run,
    async admit(client, event, slot) {
      if (!slot) throw new Error('Missing Community effect slot');
      const { envelope, eventSeq, workflowId } = slot;
      if (
        envelope.events[eventSeq] !== event ||
        !effect.types.includes(event.type) ||
        workflowId !== effectWorkflowId(envelope, eventSeq, effect.name) ||
        event.source !== `urn:rezics:log:${envelope.partition}.${envelope.epoch}` ||
        event.sequence !== envelope.position.toString().padStart(19, '0')
      )
        throw new Error('Invalid Community effect slot');
      const direct = effect.isNoop?.(event) === true;
      const admitted = await admitSource.run(client, {
        partition_no: envelope.partition,
        position: envelope.position,
        event_seq: eventSeq,
        consumer: effect.name,
        workflow: workflowId,
        epoch: envelope.epoch,
        event_id: event.id,
        event_type: event.type,
        subject: event.subject ?? null,
        recorded: event.time,
        data: jsonParameter(event.data),
        direct,
      });
      if (!admitted?.admitted) throw new Error('Missing original Community effect');
      if (direct) return;
      if (effect.name === partyLocator)
        await openLocatorWork(client, [{ workflow_id: workflowId, effect: effect.name }]);
      await wake.run(client, { task: 'effect', partition_no: envelope.partition, locator: effect.name });
    },
  };
}

/** Release the source checkout before any native command. Its open receipt
 * retains the original payload until the handler and any locator work finish. */
export async function advanceCommunityEffect(
  pool: Pool,
  effect: Effect,
  partition: number,
  lease: string,
): Promise<boolean> {
  const key = { partition_no: partition, consumer: effect.name };
  const slot = await readSource.run(pool, { ...key, lease });
  if (!slot) return false;
  if (
    !slot.epoch ||
    !slot.workflow_id ||
    !slot.id ||
    !slot.type ||
    !slot.recorded ||
    !effect.types.includes(slot.type) ||
    slot.workflow_id !==
      effectWorkflowId({ epoch: slot.epoch, partition, position: slot.position }, slot.event_seq, effect.name)
  )
    throw new Error('Unavailable Community effect source');
  const workflow = slot.workflow_id;
  await effect.run({
    type: slot.type,
    source: `urn:rezics:log:${partition}.${slot.epoch}`,
    sequence: slot.position.toString().padStart(19, '0'),
    id: slot.id,
    specversion: '1.0',
    datacontenttype: 'application/json',
    time: slot.recorded,
    ...(slot.subject === null ? {} : { subject: slot.subject }),
    data: slot.data,
  });
  await withConnection(pool, async (client) => {
    await beginTransaction(client, client, 'BEGIN');
    try {
      const done = await completeSource.run(client, {
        ...key,
        lease,
        workflow,
        position: slot.position,
        event_seq: slot.event_seq,
      });
      if (!done?.finished) throw new Error('Community effect lease lost');
      if (effect.name === partyLocator) await completeLocatorWork(client, workflow);
      await client.query('COMMIT');
    } catch (error) {
      await rollbackTransaction(client);
      throw error;
    }
  });
  return true;
}
