import type { Pool } from 'pg';
import type { KeyRing } from '../tokens/seal.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { type SearchCursorBinding, type SearchSortValue } from './cursor.ts';
import type { DiscoveryEngineHit, DiscoveryRegistry } from './discovery.ts';
import type { PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import { type OpenSearch } from './opensearch.ts';
type Activation = {
    digest: string;
    head: number;
};
export type HomeViewScope = {
    target: DiscoveryTarget;
    release: Activation;
};
export type HomeView = Readonly<{
    id: string;
    pit: string;
    cutAt: number;
    expiresAt: number;
}>;
export type HomeOrderedRead = Readonly<{
    after?: readonly SearchSortValue[];
    cutAt: number;
    read(after: readonly SearchSortValue[] | undefined, size: number): Promise<readonly DiscoveryEngineHit[]>;
    owner<T>(keys: number, read: () => Promise<T>): Promise<T>;
    cursor(after: readonly SearchSortValue[]): Promise<string>;
    finish(): Promise<void>;
}>;
export declare function readPublishedHomeView(pool: Pool, scope: HomeViewScope, deadline: number, id?: string, minimum?: number): Promise<{
    id: string;
    pit: string;
    cutAt: number;
    expiresAt: number;
} | undefined>;
export declare function homeViewNeedsPublication(pool: Pool, scope: HomeViewScope, deadline: number): Promise<boolean>;
/** Transfer a genuine independent serving capture before its original reclaim time.
 * The normal PIT reclaimer and erasure inventory continue to own the physical reader. */
export declare function publishHomeView(pool: Pool, scope: HomeViewScope, queried: PublicFilterQueriedObservation, cutAt: number, deadline: number): Promise<boolean>;
export declare function isHomeViewCursor(value: string | undefined): value is string;
export declare function encodeHomeViewCursor(keys: KeyRing, binding: SearchCursorBinding, scope: HomeViewScope, view: HomeView, after: readonly SearchSortValue[], now: number): Promise<string>;
export declare function decodeHomeViewCursor(keys: KeyRing, binding: SearchCursorBinding, scope: HomeViewScope, cursor: string, now: number): Promise<{
    id: string;
    expiresAt: number;
    after: SearchSortValue[];
}>;
/** The connection is held only while acquiring and using this particular engine
 * context. No owner hydration or HTTP disclosure runs under the advisory hold. */
export declare function readHomeViewPage(input: {
    pool: Pool;
    search: OpenSearch;
    registry: DiscoveryRegistry;
    scope: HomeViewScope;
    view: HomeView;
    query: Record<string, unknown>;
    after?: readonly SearchSortValue[];
    size: number;
    deadline: number;
}): Promise<readonly DiscoveryEngineHit[]>;
export {};
