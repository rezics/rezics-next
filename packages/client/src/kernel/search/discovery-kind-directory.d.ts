import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { DiscoveryKindDirectoryPage } from './discovery-api.ts';
import type { DiscoveryProducerEntry } from './index.ts';
import type { OpenSearch } from './opensearch.ts';
export type DiscoveryKindDirectoryRead = (principal: 'anonymous' | `account:${string}`, request: {
    limit: number;
    cursor?: string;
    languages?: readonly string[];
}, deadline: number) => Promise<DiscoveryKindDirectoryPage>;
type Dependencies = {
    pool: Pool;
    routeKey: Uint8Array;
    search: OpenSearch;
    prefix: string;
    keys: KeyRing;
    clock: KernelClock;
};
/** Filter labels depend on the published reader catalogue. Reading them discloses no member of the population. */
export declare function createDiscoveryKindDirectory(config: Dependencies, producers: DiscoveryProducerEntry): DiscoveryKindDirectoryRead;
export {};
