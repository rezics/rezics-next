import type { SpaceDiscoveryDependencyReadiness } from '../community/index.ts';
import { DiscoveryProducerCoverageError } from './discovery-errors.ts';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducers } from './discovery-api.ts';

export type DiscoveryCapabilityWitnesses = Readonly<
  Record<string, Extract<SpaceDiscoveryDependencyReadiness, { state: 'ready' }>>
>;
export type DiscoveryProducerOmission = Readonly<{
  kind: DiscoveryMetadataKind;
  state: 'preparing' | 'unavailable';
}>;

/** Required public metadata kinds for a complete second-scope discovery generation. */
export const SECOND_SCOPE_PUBLIC_METADATA_KINDS = Object.freeze(['collection', 'review', 'space'] as const);

/** Classify each native metadata producer without turning one absent source into global unavailability. */
export async function classifyDiscoveryMetadataProducers(
  producers: DiscoveryMetadataProducers,
  purpose?: 'population',
  kinds: readonly DiscoveryMetadataKind[] = SECOND_SCOPE_PUBLIC_METADATA_KINDS,
): Promise<{
  availableKinds: DiscoveryMetadataKind[];
  omittedKinds: DiscoveryProducerOmission[];
  witnesses: DiscoveryCapabilityWitnesses;
}> {
  const witnesses: Record<string, Extract<SpaceDiscoveryDependencyReadiness, { state: 'ready' }>> = {};
  const availableKinds: DiscoveryMetadataKind[] = [];
  const omittedKinds: DiscoveryProducerOmission[] = [];
  for (const kind of kinds) {
    const producer = producers[kind];
    if (!producer) {
      omittedKinds.push({ kind, state: 'unavailable' });
      continue;
    }
    const readiness = await producer.readiness(purpose);
    if (kind === 'space' && readiness === 'ready')
      throw new DiscoveryProducerCoverageError({ missingKinds: [], unsupportedKinds: [kind], duplicateKinds: [] });
    const state = typeof readiness === 'string' ? readiness : readiness.state;
    if (state !== 'ready') {
      omittedKinds.push({ kind, state });
      continue;
    }
    if (typeof readiness !== 'string') {
      if (readiness.state !== 'ready' || !readiness.generation || !readiness.cut)
        throw new TypeError('Native discovery capability has no generation/cut witness');
      witnesses[kind] = structuredClone(readiness);
    }
    availableKinds.push(kind);
  }
  return { availableKinds, omittedKinds, witnesses };
}

/** Ready witnesses only. A preparing or unavailable producer is omitted, including when its adapter is installed. */
export async function discoveryCapabilityWitnesses(producers: DiscoveryMetadataProducers) {
  return (await classifyDiscoveryMetadataProducers(producers)).witnesses;
}
