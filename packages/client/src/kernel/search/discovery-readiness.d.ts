import type { RealmDiscoveryDependencyReadiness } from '../community/index.ts';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducers } from './discovery-api.ts';
export type DiscoveryReadinessSchedule = 'serial' | 'overlap';
export type DiscoveryCapabilityWitnesses = Readonly<Record<string, Extract<RealmDiscoveryDependencyReadiness, {
    state: 'ready';
}>>>;
export type DiscoveryProducerOmission = Readonly<{
    kind: DiscoveryMetadataKind;
    state: 'preparing' | 'unavailable';
}>;
/** Required public metadata kinds for a complete second-scope discovery generation. */
export declare const SECOND_SCOPE_PUBLIC_METADATA_KINDS: readonly ["collection", "review", "realm", "template"];
/** Classify each native metadata producer without turning one absent source into global unavailability. */
export declare function classifyDiscoveryMetadataProducers(producers: DiscoveryMetadataProducers, purpose?: 'population', kinds?: readonly DiscoveryMetadataKind[], schedule?: DiscoveryReadinessSchedule): Promise<{
    availableKinds: DiscoveryMetadataKind[];
    omittedKinds: DiscoveryProducerOmission[];
    witnesses: DiscoveryCapabilityWitnesses;
}>;
/** Ready witnesses only. A preparing or unavailable producer is omitted, including when its adapter is installed. */
export declare function discoveryCapabilityWitnesses(producers: DiscoveryMetadataProducers): Promise<Readonly<Record<string, Readonly<{
    state: 'ready';
    generation: string;
    cut: string;
    capabilities: Readonly<{
        context: 'connected';
        media: 'connected';
        exposure: 'connected';
        'source-fence': "connected";
    }>;
}>>>>;
