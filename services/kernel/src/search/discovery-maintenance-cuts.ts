import type { PoolClient } from 'pg';
import { BATCH_ENVELOPES } from '../events/log.ts';
import { prepareDiscoveryMaintenanceAdvance } from '../semantic/discovery-write-preparation.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { discoveryConsumer } from './consumer-name.ts';
import type { DiscoveryCut } from './generations.ts';
import { discoveryIndexName } from './indices.ts';
import { SEARCH_IDENTITY_WRITER_CHANGED } from './identity-epoch-participant-events.ts';

/** Bound the complete suffix from the oldest of the six certified source points. */
export function maintenanceCutCandidates(cuts: readonly DiscoveryCut[]) {
  let remaining = BATCH_ENVELOPES;
  const deferred = new Set<DiscoveryCut>();
  const candidates = cuts.filter((row) => {
    const head = BigInt(row.head);
    if (row.collection_epoch === null) return false;
    let first = head;
    for (const position of [
      row.position,
      row.semantic_position,
      row.collection_position,
      row.review_position,
      row.realm_position,
      row.template_position,
    ]) {
      if (position === null) return false;
      const cut = BigInt(position);
      if (cut < 0n || cut > head) return false;
      if (cut < first) first = cut;
    }
    const span = head - first;
    if (span < 1n || span > BigInt(BATCH_ENVELOPES)) return false;
    if (span > BigInt(remaining)) {
      deferred.add(row);
      return false;
    }
    remaining -= Number(span);
    return true;
  });
  return { candidates, deferred };
}

/** The real producers have just observed the proposed head. Recheck the exact received suffix and CAS all
 * six original certificates together. An unproved position leaves the ordinary reconciliation path intact. */
export async function advanceMaintenanceCuts(
  client: PoolClient,
  target: DiscoveryTarget,
  cuts: readonly DiscoveryCut[],
) {
  const { prefix, generation, uuid, incarnation } = target;
  const { text, values } = prepareDiscoveryMaintenanceAdvance({
    prefix,
    generation,
    uuid,
    incarnation,
    cutsJson: JSON.stringify(cuts),
    consumer: discoveryConsumer(prefix, generation),
    writerEvent: SEARCH_IDENTITY_WRITER_CHANGED,
    index: discoveryIndexName(prefix, generation),
  });
  const result = await client.query<{ partition: number; advanced: boolean }>(text, values);
  return result.rows;
}
