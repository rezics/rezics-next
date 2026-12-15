import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { relayConcurrencyForPool, startRelays, type Relay } from '../events/relays.ts';
import { importCatalogueLinkRelayObservers } from './import-catalogue-link-trace.ts';
import { contextRelationRepair, linkProjection, LINKS_CONSUMER } from './links.ts';
import { createRelationDestinations } from './relation-destinations.ts';
import { createSubjectPagePublicationRelay } from './subject-page-publication-relay.ts';

/** Keep inverse and Page consumers together. They can share one destination
 * mutation only while both independent source grants remain held here. */
export function startRelationRelays(pool: Pool, clock: KernelClock, routeKey: Uint8Array, review?: Relay) {
  const destinations = createRelationDestinations();
  const links = linkProjection(pool, contextRelationRepair(pool, routeKey), {
    repairSteps: 8,
    receivePageDependencies: true,
    destinations,
  });
  const pages = createSubjectPagePublicationRelay({ pool, clock, destinations });
  // Preserve four slots on a ten-session worker. Scale the same share on
  // larger pools, capped at eight to bound simultaneous receivers.
  const ceiling = review ? Math.min(8, Math.max(4, Math.floor((pool.options.max ?? 10) * 0.4))) : 8;
  return startRelays(pool, review ? [links, review, pages] : [links, pages], {
    concurrency: relayConcurrencyForPool(pool, ceiling),
    ...importCatalogueLinkRelayObservers(LINKS_CONSUMER),
  });
}
