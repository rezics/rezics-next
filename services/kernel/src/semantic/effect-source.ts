import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { EffectCoordinates } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { deadlineFor } from '../request/deadline.ts';
import readSource from './effect-source.sql';
import { IDENTITY_RATING_REPAIR_CONTINUATION, IDENTITY_RATING_REPAIR_WAKE, SEMANTIC_LOCATOR_SCHEDULED } from './events.ts';

export type SemanticWake = Pick<CloudEvent, 'source' | 'sequence' | 'type' | 'subject' | 'data'>;

/** Keep original data out of both workflow and step inputs. The outer effect
 * marks this exact receipt complete only after the native operation commits. */
export function coordinateSemanticEffect(
  pool: Pool,
  effect: { name: string; types: string[]; run(event: SemanticWake): Promise<void> },
  emptyType?: string,
) {
  return {
    ...effect,
    coordinateInput: {
      types: effect.types,
      async run(event: EffectCoordinates) {
        // Book creation cannot invalidate an earlier rendition.
        if (event.type === emptyType) return;
        const workflowId = DBOS.workflowID;
        if (!workflowId) throw new TypeError('Missing Semantic delivery workflow');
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
        if (row?.state !== 'open' || row.payloadState !== 'present')
          throw new TypeError('Missing original Semantic delivery slot');
        if (event.type === SEMANTIC_LOCATOR_SCHEDULED) {
          if (!row.locatorPosition) throw new TypeError('Missing original Semantic locator delivery');
          return effect.run({ ...event, data: { position: row.locatorPosition } });
        }
        if (event.type === IDENTITY_RATING_REPAIR_CONTINUATION || event.type === IDENTITY_RATING_REPAIR_WAKE) {
          if (!row.repair || row.subject !== null) throw new TypeError('Missing original Rating repair event');
          return effect.run({ ...event, data: row.repair });
        }
        await effect.run({
          ...event,
          ...(row.subject === null ? {} : { subject: row.subject }),
          data: {
            ...(row.target === null ? {} : { id: row.target }),
            ...(row.kind === null ? {} : { kind: row.kind }),
            ...(row.accountId === null ? {} : { accountId: row.accountId }),
          },
        });
      },
    },
  };
}
