import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import { deadlineFor } from '../request/deadline.ts';
import read from './effect-source.sql';

/** New generic workflows and their steps receive log coordinates only. Older
 * payload-bearing deliveries still run through the original event handler. */
export function coordinateRatingEffect(pool: Pool, effect: Effect): Effect {
  return {
    ...effect,
    coordinateInput: {
      types: effect.types,
      async run(event) {
        const workflowId = DBOS.workflowID;
        if (!workflowId) throw new TypeError('Missing Rating effect workflow');
        const slot = await withBoundedReadConnection(pool, deadlineFor(15_000), (client) =>
          read.run(client, {
            workflow_id: workflowId,
            consumer: effect.name,
            position: event.sequence,
            event_type: event.type,
            source: event.source,
          }),
        );
        if (slot?.state === 'completed' && slot.coordinateOnly) return;
        if (slot?.state !== 'open' || slot.payloadState !== 'present' || !slot.time)
          throw new TypeError('Missing original Rating effect slot');
        // Keep the original microsecond timestamp for counted-vote resolution.
        await effect.run({
          ...event,
          specversion: '1.0',
          id: slot.id,
          ...(slot.subject === null ? {} : { subject: slot.subject }),
          time: slot.time,
          datacontenttype: 'application/json',
          data: slot.data,
        });
      },
    },
  };
}
