import type { PoolClient } from 'pg';
import { type FilterRelease } from '@rezics/filter';
import type { DiscoveryGeneration } from './generations.ts';
import type { CustodyDefinition } from './public-filter-custody-contract.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from './discovery.ts';
type CoverageTarget = Pick<DiscoveryGeneration, 'prefix' | 'generation' | 'uuid' | 'incarnation'>;
export type DiscoveryCandidateRegistration = {
    registration: string;
    consumer: string;
    definition: string;
};
export type BookCandidateCoverage = {
    status: 'unproven' | 'checkpoint-unavailable' | 'checkpoint-changed';
} | {
    status: 'verified';
    named: DiscoveryCandidateRegistration;
    proof: NonNullable<Awaited<ReturnType<typeof readDiscoveryCandidateCoverage>>>;
};
export declare function defaultHomeDiscoveryPlan(registry: DiscoveryRegistry): DiscoveryConsumerCaptureInput | undefined;
/** The native population proof binds dependency keys and the physical allocation. The
 * enrollment operands are stable across restarts. Its hits never serve another query. */
export declare function bookFilterPopulationPlan(registry: DiscoveryRegistry, release: FilterRelease): DiscoveryConsumerCaptureInput | undefined;
/** Match the exact background capture returned by Source after repair. */
export declare function isBookFilterPopulationCapture(capture: DiscoveryConsumerCaptureInput, registry: DiscoveryRegistry, release: FilterRelease): boolean;
/** A point observation of the named candidate's original preparation, not an activation fence. */
export declare function readDiscoveryCandidateCoverage(client: Pick<PoolClient, 'query'>, target: CoverageTarget, locator: string | DiscoveryCandidateRegistration, mode?: 'candidate' | 'book-view' | 'publish-book-view'): Promise<{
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
    privacy_baseline_clock?: string | null;
    privacy_baseline_continuity?: string | null;
    privacy_head_lineage?: string | null;
    privacy_head_ranges?: Buffer | null;
} | undefined>;
/** Use the exact definition resolved by Source and the installed enrollment identity. */
export declare function discoveryCandidateRegistration(target: CoverageTarget, definition: Pick<CustodyDefinition, 'source' | 'meaning' | 'readDefinition'>): DiscoveryCandidateRegistration | undefined;
export {};
