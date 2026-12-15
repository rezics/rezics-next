import type { RealmDiscoveryDependencyReadiness } from '../community/index.ts';
import { DiscoveryProducerCoverageError } from './discovery-errors.ts';
import { openBookOwners } from './book-owner-query.ts';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducers } from './discovery-api.ts';

export type DiscoveryReadinessSchedule = 'serial' | 'overlap';

export type DiscoveryCapabilityWitnesses = Readonly<
  Record<string, Extract<RealmDiscoveryDependencyReadiness, { state: 'ready' }>>
>;
export type DiscoveryProducerOmission = Readonly<{
  kind: DiscoveryMetadataKind;
  state: 'preparing' | 'unavailable';
}>;

/** Required public metadata kinds for a complete second-scope discovery generation. */
export const SECOND_SCOPE_PUBLIC_METADATA_KINDS = Object.freeze(['collection', 'review', 'realm', 'template'] as const);

/** Classify each native metadata producer without turning one absent source into global unavailability. */
export async function classifyDiscoveryMetadataProducers(
  producers: DiscoveryMetadataProducers,
  purpose?: 'population',
  kinds: readonly DiscoveryMetadataKind[] = SECOND_SCOPE_PUBLIC_METADATA_KINDS,
  schedule: DiscoveryReadinessSchedule = 'serial',
): Promise<{
  availableKinds: DiscoveryMetadataKind[];
  omittedKinds: DiscoveryProducerOmission[];
  witnesses: DiscoveryCapabilityWitnesses;
}> {
  const opening =
    purpose === 'population' && schedule === 'overlap' && kinds.includes('review') && kinds.includes('realm')
      ? openBookOwners(producers)
      : undefined;
  const read = async (kind: DiscoveryMetadataKind) => {
    const producer = producers[kind];
    const observed = opening && (kind === 'review' || kind === 'realm') ? (await opening)[kind] : undefined;
    const readiness = observed ?? (producer ? await producer.readiness(purpose) : 'unavailable');
    if (typeof readiness === 'string') {
      if (kind === 'realm' && readiness === 'ready')
        throw new DiscoveryProducerCoverageError({ missingKinds: [], unsupportedKinds: [kind], duplicateKinds: [] });
      return readiness;
    }
    if (readiness.state !== 'ready') return readiness.state;
    if (!readiness.generation || !readiness.cut)
      throw new TypeError('Native discovery capability has no generation/cut witness');
    return structuredClone(readiness);
  };

  // Drain the fixed owner set on failure, then apply its declared order to the states and errors.
  const observations = schedule === 'overlap' ? await Promise.allSettled(kinds.map(read)) : undefined;
  const witnesses: Record<string, Extract<RealmDiscoveryDependencyReadiness, { state: 'ready' }>> = {};
  const availableKinds: DiscoveryMetadataKind[] = [];
  const omittedKinds: DiscoveryProducerOmission[] = [];
  for (const [index, kind] of kinds.entries()) {
    const observation = observations?.[index];
    if (observation?.status === 'rejected') throw observation.reason;
    const readiness = observation ? observation.value : await read(kind);
    if (typeof readiness !== 'string') witnesses[kind] = readiness;
    else if (readiness !== 'ready') {
      omittedKinds.push({ kind, state: readiness });
      continue;
    }
    availableKinds.push(kind);
  }
  return { availableKinds, omittedKinds, witnesses };
}

/** Ready witnesses only. A preparing or unavailable producer is omitted, including when its adapter is installed. */
export async function discoveryCapabilityWitnesses(producers: DiscoveryMetadataProducers) {
  return (await classifyDiscoveryMetadataProducers(producers)).witnesses;
}
