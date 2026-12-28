import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import type { DiscoveryTarget } from './account-discovery.ts';
import { closingBookRealm } from './book-owner-query.ts';
import type { DiscoveryMetadataProducers } from './discovery-api.ts';
import { DiscoveryProducerCoverageError } from './discovery-errors.ts';
import { discoveryCapabilityWitnesses, type DiscoveryCapabilityWitnesses } from './discovery-readiness.ts';
import { discoveryIndexName } from './indices.ts';
import { searchTurnMetadataProducers, withSearchConnection } from './search-turn.ts';

export type DiscoveryCapabilityBinding = Readonly<{
  physicalTarget: string;
  uuid: string;
  incarnation: string;
  witnesses: DiscoveryCapabilityWitnesses;
}>;
export type DiscoveryGeneration = DiscoveryTarget & {
  state: string;
  kinds: string[];
  capability: DiscoveryCapabilityBinding | null;
  bookRetained?: boolean;
};

export function discoveryCapabilityMatches(
  target: DiscoveryTarget,
  binding: DiscoveryCapabilityBinding | null | undefined,
  witnesses: DiscoveryCapabilityBinding['witnesses'],
): boolean {
  return (
    !!binding &&
    binding.physicalTarget === discoveryIndexName(target.prefix, target.generation) &&
    binding.uuid === target.uuid &&
    binding.incarnation === target.incarnation &&
    isDeepStrictEqual(binding.witnesses, witnesses)
  );
}

/** Used before and after native work, including final disclosure on a retained physical target. */
export async function assertDiscoveryCapabilityBinding(
  pool: Pool,
  target: DiscoveryTarget & Partial<Pick<DiscoveryGeneration, 'capability'>>,
  producers: DiscoveryMetadataProducers,
  bookPage = false,
): Promise<void> {
  // Native status-only producers fence their own rows. Only a witness-producing
  // adapter can change this binding; always recheck Realm and every bound kind.
  const bound = target.capability?.witnesses ?? {};
  const witnessed = Object.fromEntries(
    Object.entries(producers).filter(
      ([kind, producer]) =>
        kind === 'realm' || producer?.pageCapabilityWitness !== 'none' || Object.hasOwn(bound, kind),
    ),
  );
  const boundKinds = Object.keys(target.capability?.witnesses ?? {});
  const generation = {
    text: `SELECT capability FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1 AND generation=$2
       AND index_uuid=$3 AND incarnation=$4::uuid AND state NOT IN ('allocated','retired','quarantined')`,
    values: [target.prefix, target.generation, target.uuid, target.incarnation],
  };
  const realm =
    bookPage && producers.realm && Object.keys(witnessed).length === 1 && closingBookRealm(pool, producers.realm);
  let witnesses: DiscoveryCapabilityWitnesses;
  let capability: DiscoveryCapabilityBinding | null | undefined;
  if (realm) {
    // A new capability read after FINAL must compare the published generation
    // with the actual closing Realm witness, even on an empty Review home.
    const result = await withSearchConnection(pool, (client) => realm(client, generation));
    if (result.realm.state === 'ready' && (!result.realm.generation || !result.realm.cut))
      throw new TypeError('Native discovery capability has no generation/cut witness');
    witnesses = result.realm.state === 'ready' ? { realm: result.realm } : {};
    capability = result.companion as DiscoveryCapabilityBinding | null;
  } else {
    witnesses = await discoveryCapabilityWitnesses(searchTurnMetadataProducers(witnessed));
    if (Object.keys(witnesses).length === 0 && boundKinds.length === 0 && !producers.realm) return;
    capability = await withSearchConnection(
      pool,
      async (client) =>
        (await client.query<{ capability: DiscoveryCapabilityBinding | null }>(generation)).rows[0]?.capability,
    );
  }
  if (!discoveryCapabilityMatches(target, capability, witnesses))
    throw new DiscoveryProducerCoverageError({
      missingKinds: [],
      unsupportedKinds: [
        ...new Set([...boundKinds, ...Object.keys(witnesses), ...Object.keys(capability?.witnesses ?? {})]),
      ],
      duplicateKinds: [],
    });
}
