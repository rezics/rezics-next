import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import { lookupEventType } from '../events/catalogue.ts';
import type { Effect } from '../events/effects.ts';
import { deadlineFor } from '../request/deadline.ts';
import readSource from './effect-source.sql';

/** Read the original inside effect.run, releasing its connection before any
 * owner operation. The relay closes this receipt only after that operation. */
export function coordinateContentEffect(pool: Pool, effect: Effect): Effect {
  return {
    ...effect,
    coordinateInput: {
      types: effect.types,
      async run(event) {
        try {
          const workflowId = DBOS.workflowID;
          if (!workflowId || !effect.types.includes(event.type)) throw new TypeError('Invalid Content delivery');
          const row = await withBoundedReadConnection(pool, deadlineFor(15_000), (client) =>
            readSource.run(client, {
              workflow_id: workflowId,
              consumer: effect.name,
              position: event.sequence,
              event_type: event.type,
              source: event.source,
            }),
          );
          if (row?.state === 'completed' && row.coordinateOnly) return;
          if (
            row?.state !== 'open' ||
            row.payloadState !== 'present' ||
            !row.time ||
            !lookupEventType(event.type)?.Check(row.data)
          )
            throw new TypeError('Missing original Content delivery slot');
          await effect.run({
            ...event,
            specversion: '1.0',
            datacontenttype: 'application/json',
            id: row.id,
            time: row.time,
            ...(row.subject === null ? {} : { subject: row.subject }),
            data: row.data,
          });
        } catch {
          // The SDK aggregates exhausted attempts. Never attach an owner's
          // query, storage key, classifier reply or originating event to it.
          throw new Error('Content delivery failed');
        }
      },
    },
  };
}
