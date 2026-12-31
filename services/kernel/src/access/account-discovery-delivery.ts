import { nativeQueryValues } from '../database/native-source-query.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import type { NativeEffect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { SUBJECT_ADOPTED, SUBJECT_REVISED } from '../semantic/events.ts';
import type { WorkContext } from '../work/registry.ts';
import finishWake from './account-discovery-finish-wake.sql';
import { handleRoute } from './handle-route.ts';

/** Only a newly inserted slot can finish here. The native intents and Source
 * barriers already committed with the change and survive a missed in-memory
 * wake. Finishing the wake does not acknowledge that independent work. */
function discoveryWake(name: string, types: string[], notify: (event: CloudEvent) => void): NativeEffect {
  return {
    name,
    types,
    delivery: 'native',
    deferCompletion: true,
    async admit(client, event, slot) {
      if (
        !slot ||
        !types.includes(event.type) ||
        slot.envelope.events[slot.eventSeq] !== event ||
        effectWorkflowId(slot.envelope, slot.eventSeq, name) !== slot.workflowId
      )
        throw new Error('Missing Account discovery wake slot');
      const { partition, position, epoch } = slot.envelope;
      notify(event);
      const result = await client.query(
        finishWake.sql,
        nativeQueryValues(finishWake, {
          partition_no: partition,
          position,
          event_seq: slot.eventSeq,
          epoch,
          event_id: event.id,
          event_type: event.type,
          consumer: name,
          workflow_id: slot.workflowId,
        }),
      );
      if (result.rowCount !== 1) throw new Error('Account discovery wake receipt unavailable');
    },
  };
}

export function registerAccountDiscoveryDelivery(
  context: Pick<WorkContext, 'addNativeEffects'>,
  wake: (kind: 'account' | 'withdrawal' | 'statement', home: number) => void,
): void {
  const wakeHome = (event: CloudEvent) => {
    const data = event.data as { accountId?: string; id?: string; visibility?: string };
    if (data.visibility === 'visible') return;
    const withdrawal = event.type === 'com.rezics.subject.visibility_changed.v1';
    const id = withdrawal ? data.id : data.accountId;
    const route = id ? routeOf(id) : null;
    if (route !== null) wake(withdrawal ? 'withdrawal' : 'account', partitionOf(route));
  };
  // Relay admission wakes the serial service. The committed native work
  // survives a lost wakeup and is still found by the ordinary sweep.
  context.addNativeEffects?.([
    discoveryWake(
      'account_discovery_registration',
      [
        'com.rezics.access.actor-pending.v1',
        'com.rezics.access.actor-activated.v1',
        'com.rezics.access.handle-reserved.v1',
        'com.rezics.access.handle-claimed.v1',
        'com.rezics.access.registration-handle-released.v1',
      ],
      (event) => {
        const data = event.data as { accountId: string; handle?: string };
        if (data.handle === undefined) {
          wakeHome(event);
          return;
        }
        wake('account', partitionOf(handleRoute(data.handle)));
      },
    ),
    discoveryWake(
      'public_filter_statement_redrive',
      [
        SUBJECT_REVISED,
        SUBJECT_ADOPTED,
        'com.rezics.subject.statement_visibility_changed.v1',
        'com.rezics.statement.retracted.v1',
      ],
      (event) => {
        // A Global selection can be replaced by an ordinary adoption or a direct
        // assertion. Both commit the property barrier before the event is relayed.
        const data = event.data as { kind?: string; id?: string; visibility?: string };
        if (event.type === SUBJECT_REVISED && data.kind !== 'adopt') return;
        const id = data.id ?? event.subject;
        if (data.visibility === 'visible' || !id || (event.subject && event.subject !== id)) return;
        const route = routeOf(id);
        if (route === null) return;
        wake('statement', partitionOf(route));
      },
    ),
    {
      ...discoveryWake(
        'account_discovery_redrive',
        [
          'com.rezics.access.account-updated.v1',
          'com.rezics.access.account-tombstoned.v1',
          'com.rezics.subject.visibility_changed.v1',
        ],
        wakeHome,
      ),
      // A queued full-event workflow retains its original delivery and
      // payload obligations. Fresh events never enter the SDK.
      async run(event) {
        wakeHome(event);
      },
    },
  ]);
}
