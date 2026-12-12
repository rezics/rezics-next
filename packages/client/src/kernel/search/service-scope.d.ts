import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import { createSearchScopeSource } from './scope-source.ts';
import type { SearchServiceContract, SearchServiceOptions } from './service-contract.ts';
import type { WorkAllowance } from './scope-execution.ts';
import { type CompleteBookWindow } from './zone-book-window.ts';
import type { RealmSubjectSource } from '../content/index.ts';
import type { SearchLibraryScopePort } from './library-scope-port.ts';
export type SearchService = SearchServiceContract;
export type ScopeRuntime = Omit<Parameters<typeof createSearchScopeSource>[0], 'evidence'> & {
    publicFilters?: NonNullable<SearchServiceOptions['publicFilters']>;
    realmSubjectsForReader?: (reader: LeafOptions) => RealmSubjectSource | undefined;
    library?: SearchLibraryScopePort;
};
export type BoundScopeRuntime = ScopeRuntime & {
    runIndexRequest<T>(metered: ScopeRuntime['client'], read: () => Promise<T>): Promise<T>;
};
/**
 * INTERNAL constructor handoff. Only createSearchService in search/service.ts may call this,
 * with its resolved pool, client, prefix, source and release reader. Never register an injected
 * service, clone or mock, and never expose this runtime to a scope consumer.
 * Registration records ownership; it asserts no canonical, source or evidence capability.
 */
export declare function registerSearchScopeRuntime(service: SearchService, runtime: BoundScopeRuntime): void;
/** Only the constructor's installed public runtime can admit a complete Zone window. */
export declare function readCompleteBookWindow(service: SearchService, options: LeafOptions, releaseDigest: string, pageSize: number, allowance: WorkAllowance, type?: 'schema:Book' | 'bf:Instance'): Promise<CompleteBookWindow>;
/**
 * Reuse the constructor's runtime and the caller's actual reader context. Runtime ownership
 * permits admission, not native readiness; the Source owns capability checks during preparation.
 * The same runtime carries Content's RealmSubjectSource or its disclosure/maintenance
 * composition. Realm preparation, finite prefix capture, predicate refinement and final
 * page revalidation use that installed source with these exact reader options. Absent live
 * maintenance remains unavailable; population_ready is preparation input, never a page.
 */
export declare function createSearchScopeForService(service: SearchService, options: LeafOptions): ReturnType<typeof createSearchScopeSource>;
