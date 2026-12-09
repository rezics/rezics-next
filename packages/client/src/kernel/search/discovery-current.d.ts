import { type DiscoveryFilterDocument, type FilterRelease } from '@rezics/filter';
import type { BookPageSummaries } from '../semantic/summaries.ts';
import { type DiscoveryReadContext, type DiscoveryRegistry, type DiscoveryOwnerRegistry, type DiscoveryEngineHit, type DiscoveryEngineResult, type DiscoveryKey, type DiscoveryUnionHit, type AccountSnapshot, type AccountDiscoverySource } from './discovery.ts';
import type { DiscoveryCandidate } from './discovery-query.ts';
import { type SearchDisclosureApplication } from './disclosure-application.ts';
import type { ConceptFilterExecution } from './concept-browse-statements.ts';
import type { BookPageDisclosureCheck } from './public-filter-coverage-page.ts';
import type { IndexedSubject, RelationFacetMatch } from './source.ts';
type AdmitHomeRead = <T>(read: () => Promise<T>) => Promise<T>;
export declare function readCandidateHomes<T extends {
    id: string;
}, Result>(keys: readonly T[], read: (partition: number, keys: readonly T[]) => Promise<Result>, admit?: AdmitHomeRead): Promise<Result[]>;
export declare function readCandidateAccounts(source: AccountDiscoverySource, keys: readonly {
    id: string;
}[], invalidSnapshot?: () => never, admit?: AdmitHomeRead): Promise<{
    ids: readonly string[];
    snapshot: AccountSnapshot;
}[]>;
/** One bounded positional owner batch for original primary keys, including duplicate positions.
 * The initial native snapshots supply their own revisions; an attached summary or engine hit
 * cannot supply one. Reuse those exact snapshots in the ordinary current/disclosure checker,
 * rather than observing the owners a second time to reconstruct synthetic engine candidates.
 */
export declare function currentDiscoveryPrimaryCandidates(registry: DiscoveryRegistry, keys: readonly DiscoveryKey[], filter: DiscoveryFilterDocument | undefined, release: FilterRelease, context: DiscoveryReadContext & {
    conceptFilter?: ConceptFilterExecution;
}): Promise<readonly boolean[]>;
export type DiscoverySubjectRefusal = 'relation_unproven' | 'text_unproven' | 'subject_home_position_changed' | 'subject_anchor_changed' | 'subject_values_changed';
export type SubjectHomePositionObservation = Readonly<{
    partition: number;
    openingPosition: string;
    original?: Readonly<{
        epoch: number;
        position: string;
    }>;
    closing: Readonly<{
        epoch?: number;
        position: string;
        bookUnchangedSince?: string;
    }>;
}>;
/** Membership/summary checking only. Whole-query exclusion/order safety must bracket this operation
 * through the canonical native Source and consumer; returned candidates alone never certify a page.
 */
export type BookPageSummaryReader = (ids: readonly string[], selection: Readonly<{
    limit: number;
    exhausted: boolean;
    openingTerms?: NonNullable<DiscoveryEngineResult['bookTerms']>;
}>, context: DiscoveryReadContext) => Promise<BookPageSummaries & {
    retainCandidateClose?(check: BookPageDisclosureCheck): void;
}>;
type CurrentCandidateContext = DiscoveryReadContext & {
    conceptFilter?: ConceptFilterExecution;
    allowDefiniteRelationNonmatches?: true;
    initialBookTerms?: DiscoveryEngineResult['bookTerms'];
    /** The retained Book page needs its next usable hit to set the consumed raw boundary. */
    bookPage?: Readonly<{
        remaining: number;
        seen: ReadonlySet<string>;
        exhausted?: boolean;
        readSummaries?: BookPageSummaryReader;
        retainLookahead?: (key: DiscoveryKey) => void;
    }>;
    retainBookCandidateClose?(check: BookPageDisclosureCheck): void;
    currentBookTextBatch?: (subjects: readonly IndexedSubject[]) => Promise<readonly RelationFacetMatch[]>;
    observeSubjectRefusal?(reason: DiscoverySubjectRefusal, home?: SubjectHomePositionObservation): void;
};
export declare function currentDiscoveryCandidates<Candidate extends DiscoveryCandidate | DiscoveryEngineHit>(registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>, candidates: readonly Candidate[], filter: DiscoveryFilterDocument | undefined, release: FilterRelease, context: CurrentCandidateContext, disclosure?: Pick<SearchDisclosureApplication, 'checkHits' | 'discloseOwnerHits'>): Promise<Map<Candidate, DiscoveryUnionHit>>;
export {};
