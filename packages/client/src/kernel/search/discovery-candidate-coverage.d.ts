import type { PoolClient } from 'pg';
import type { DiscoveryGeneration } from './generations.ts';
import type { CustodyDefinition } from './public-filter-custody-contract.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from './discovery.ts';
type CoverageTarget = Pick<DiscoveryGeneration, 'prefix' | 'generation' | 'uuid' | 'incarnation'>;
export type DiscoveryHomeRegistration = {
    registration: string;
    consumer: string;
    definition: string;
};
export declare function defaultHomeDiscoveryPlan(registry: DiscoveryRegistry): DiscoveryConsumerCaptureInput | undefined;
/** A point observation of the named candidate's original preparation, not an activation fence. */
export declare function readDiscoveryCandidateCoverage(client: Pick<PoolClient, 'query'>, target: CoverageTarget, locator: string | DiscoveryHomeRegistration): Promise<{
    registration: string;
    bootstrap: string;
    definition: string;
    release_digest: string;
    release_head: number;
    enrollment_root: string;
    receiver_generation: string;
    receiver_receipt: string;
    engine_checkpoint: string | null;
    can_replay: boolean;
    retention_current: boolean;
} | undefined>;
/** Use the exact current Home definition resolved by Source and the installed enrollment identity. */
export declare function discoveryHomeRegistration(target: CoverageTarget, definition: Pick<CustodyDefinition, 'source' | 'meaning' | 'readDefinition'>): DiscoveryHomeRegistration | undefined;
export {};
