import type { DiscoveryEngineHit, DiscoveryEngineResult, DiscoveryRegistry, DiscoveryUnionKey } from './discovery.ts';
import { type DiscoveryDocumentValue } from './discovery-documents.ts';
import { type OpenSearch } from './opensearch.ts';
import type { SearchSortValue } from './cursor.ts';
import type { CreditSearchWitness } from './credit-search.ts';
import { type EngineMatchEvidence, type MatchEvidenceQuery } from './match-evidence.ts';
export type DiscoveryOrder = 'id' | 'name' | 'relevance';
export declare const discoveryNameSort: ({
    id: string;
    kind?: never;
    identity?: never;
} | {
    id?: never;
    kind: string;
    identity?: never;
} | {
    id?: never;
    kind?: never;
    identity: string;
} | {
    name_sort: {
        order: string;
        missing: string;
    };
})[];
export declare const discoveryNameSortFields: string[];
export type DiscoveryCandidate = {
    key: DiscoveryUnionKey;
    document: DiscoveryDocumentValue;
    index: string;
    sort: SearchSortValue[];
    matched?: readonly string[];
    engineEvidence?: EngineMatchEvidence;
    creditEvidence?: readonly CreditSearchWitness[];
};
export type DiscoveryQueryPlan = {
    sort: DiscoveryOrder;
    size: number;
    query?: Record<string, unknown>;
    /** Literal bounded text, as in the existing Subject template; never a parsed term or trimmed handle. */
    boost?: string;
    filter: Record<string, unknown>;
    after?: readonly SearchSortValue[];
    matchEvidence?: MatchEvidenceQuery;
    /** The query is credited-creator text: read its nested credit inner hits as evidence. */
    creditEvidence?: boolean;
};
export declare function compareDiscoveryTuple(left: readonly SearchSortValue[], right: readonly SearchSortValue[], order: DiscoveryOrder): number;
/** Validate all fetched lookahead before any disclosure, including physical target and native identity. */
export declare function readDiscoveryCandidates(body: unknown, registry: DiscoveryRegistry, physicalTarget: string, plan: DiscoveryQueryPlan): DiscoveryCandidate[];
/** Execute only inside the native consumer's retained execution/custody. This helper supplies no privacy ACK.
 * A PIT belongs to the canonical queried observation; callers must not use a mutable alias as a substitute.
 */
export declare function queryDiscoveryCandidates(search: OpenSearch, registry: DiscoveryRegistry, physicalTarget: string, pit: string, plan: DiscoveryQueryPlan): Promise<{
    candidates: DiscoveryCandidate[];
    pit: string;
}>;
/** Canonical discovery DTO decoder. */
export declare function readDiscoveryEngineResult(body: unknown, registry: DiscoveryRegistry, physicalTarget: string, plan: DiscoveryQueryPlan): DiscoveryEngineResult;
/** Decode the owner, native order and revision evidence needed by the window. */
export declare function readProjectedDiscoveryHits(body: unknown, registry: DiscoveryRegistry, index: string, plan: Pick<DiscoveryQueryPlan, 'size' | 'sort' | 'after' | 'matchEvidence' | 'creditEvidence'> & {
    includeMatched?: false;
}): DiscoveryEngineHit[];
