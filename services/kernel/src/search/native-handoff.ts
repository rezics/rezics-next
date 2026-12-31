import { ERASURE_LOCATOR_EFFECTS, openLocatorWork, completeLocatorWork } from '../access/erasure.ts';
import { jsonParameter } from '../database/json.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import type { NativeEffect } from '../events/effects.ts';
import finish from './native-handoff.sql';

/** Dispatch ends at the durable owner handoff. Acknowledgement and public visibility
 * remain separate native decisions. A failed handoff rolls the whole relay slot back. */
export function searchHandoff(effect: NativeEffect): NativeEffect {
  const { name, types, admit } = effect;
  return {
    name,
    types,
    delivery: 'native',
    deferCompletion: true,
    async admit(client, event, slot) {
      if (
        !slot ||
        slot.envelope.events[slot.eventSeq] !== event ||
        !types.includes(event.type) ||
        slot.workflowId !== effectWorkflowId(slot.envelope, slot.eventSeq, name)
      )
        throw new Error('Search delivery needs its exact original slot');
      const { envelope, eventSeq, workflowId } = slot;
      const locator = ERASURE_LOCATOR_EFFECTS.has(name);
      if (locator) await openLocatorWork(client, [{ workflow_id: workflowId, effect: name }]);
      await admit(client, event, slot);
      if (
        !(await finish.run(client, {
          home: envelope.partition,
          position: envelope.position,
          sequence: eventSeq,
          epoch: envelope.epoch,
          event: event.id,
          type: event.type,
          data: jsonParameter(event.data),
          consumer: name,
          workflow: workflowId,
          locator,
        }))
      )
        throw new Error('Search handoff lost the original receipt');
      if (locator) await completeLocatorWork(client, workflowId);
    },
  };
}
