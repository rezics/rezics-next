import type { Pool } from 'pg';
import { DISCOVERY_DELTA } from '../../src/content/discovery-events.ts';
import { createDiscoveryMutationEffect } from '../../src/content/discovery-mutation.ts';
import { projectBatch } from '../../src/events/log.ts';

/** Deliver the committed Content events before exercising Community's rank projection. */
export async function deliverDiscoveryDeltas(pool: Pool, realmId: string) {
  const effect = createDiscoveryMutationEffect(pool);
  const { rows } = await pool.query<{ partition_no: number }>(
    "SELECT DISTINCT partition_no FROM core.outbox WHERE type = $1 AND data->>'realmId' = $2",
    [DISCOVERY_DELTA, realmId],
  );
  for (const { partition_no: partition } of rows) {
    for (;;) {
      const batch = await projectBatch(pool, {
        partition,
        consumer: 'test_realm_discovery_source',
        async apply(envelopes) {
          for (const { events } of envelopes) {
            for (const event of events) if (event.type === DISCOVERY_DELTA) await effect.run(event);
          }
        },
      });
      if (batch.status !== 'read') throw new Error('Committed discovery event delivery stopped');
      if (!batch.envelopes) break;
    }
  }
}
