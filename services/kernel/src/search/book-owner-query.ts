import type { Pool } from 'pg';
import type { companionRealmDependencyReader } from '../community/index.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { DiscoveryMetadataProducer, DiscoveryMetadataProducers } from './discovery-api.ts';

type ReviewAdmission = () => {
  deadline: number;
  text: string;
  values: readonly unknown[];
  read(value: unknown): 'ready' | 'unavailable' | undefined;
};
type RealmRead = NonNullable<ReturnType<typeof companionRealmDependencyReader>>;
type Pair = {
  pool: Pool;
  current(): boolean;
  review: DiscoveryMetadataProducer;
  sample: ReviewAdmission;
  realm: RealmRead;
};
const installed = new WeakMap<DiscoveryMetadataProducer, Pair>();

/** Only composition can provide both native plans for the same pool. A substituted
 * producer or changed method must still receive its own readiness call. */
export function bindBookOwnerReads(
  pool: Pool,
  realm: DiscoveryMetadataProducer,
  review: DiscoveryMetadataProducer,
  reads: { sample: ReviewAdmission; realm: RealmRead; current(): boolean },
) {
  const originalRealm = realm.readiness;
  const originalReview = review.readiness;
  installed.set(realm, {
    ...reads,
    pool,
    review,
    current: () => reads.current() && realm.readiness === originalRealm && review.readiness === originalReview,
  });
}

export function openBookOwners(producers: DiscoveryMetadataProducers) {
  const owners = producers.realm && installed.get(producers.realm);
  if (!owners || owners.review !== producers.review || !owners.current()) return;
  const sample = owners.sample();
  return withBoundedReadConnection(owners.pool, sample.deadline, async (client) => {
    const result = await owners.realm(client, sample);
    return { realm: result.realm, review: sample.read(result.companion) };
  });
}

export function closingBookRealm(pool: Pool, realm: DiscoveryMetadataProducer) {
  const owners = installed.get(realm);
  if (owners?.pool === pool && owners.current()) return owners.realm;
}

/** A sealed Book page still needs new Review and Realm observations. Only
 * their native pair can lend the closing statement to the signed reader. */
export function publicBookOwners(pool: Pool, producers: DiscoveryMetadataProducers) {
  const owners = producers.realm && installed.get(producers.realm);
  if (
    !owners ||
    owners.pool !== pool ||
    owners.review !== producers.review ||
    !owners.current() ||
    producers.collection?.pageCapabilityWitness !== 'none' ||
    producers.template?.pageCapabilityWitness !== 'none'
  )
    return;
  return owners;
}
