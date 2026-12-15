import type { Pool, PoolClient } from 'pg';
import type { AccessClient } from '../request/access.ts';
import type { BookRankCopyCuts, BookRankStableSeal } from '../semantic/source-binding-port.ts';
import type { DiscoveryConsumerQuery } from './discovery.ts';
import type { BookKeywordIdentityClose, ReleaseActivation, SubjectSnapshot } from './source.ts';
import type { SourceBindingFailureReason } from '../semantic/index.ts';
import type { StockBookPageFinal } from './stock-book-rank-window.ts';
import type { PublicCanonicalCaptureInput, PublicFilterConsumerCapture, PublicFilterConsumerContext, PublicFilterConsumerOperations, PublicFilterConsumerQuery, PublicFilterConsumerRefill, PublicFilterConsumerUnavailable, PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
/** Fixed labels from the original capture. No consumer, key, observation or source payload is retained. */
export type PublicFilterCaptureWitness = Readonly<{
    stage: 'definition' | 'registration' | 'population-bootstrap' | 'retained-population-bootstrap' | 'published-coverage' | 'begin' | 'population-repair';
    reason?: SourceBindingFailureReason;
}> | Readonly<{
    stage: 'open-registration-observation';
    reason: 'observation_has_consumer_work' | 'observation_without_consumer_work';
}>;
export type BookPageDisclosureCheck = (client: AccessClient, confirmOriginalAnchors?: (terms: ReadonlyMap<number, SubjectSnapshot>, originals: readonly string[]) => void, 
/** Present only when the native owner has checked this activation on the same transaction. */
activation?: ReleaseActivation, identityClose?: BookKeywordIdentityClose) => Promise<void>;
/** Prepare read-only inputs independently of the physical check. The result runs on native FINAL. */
export type BookPagePresentationClose = (() => Promise<BookPageDisclosureCheck>) & {
    /** Reassemble the same members after the candidate's FINAL was rolled back. */
    recover?: () => Promise<void>;
};
export declare class BookCardPresentationStale extends Error {
}
export type BookPageDisposition = 'close-exhausted' | 'keep-cursor';
export type BookRankWait = (delayMs: number) => Promise<void>;
/** Request-local milestones only. Never persist these as a grant or a coverage receipt. */
export type BookRankEvent = 'claim_pending' | 'claim_unavailable' | 'claim_granted' | 'claim_retry_pending' | 'claim_retry_unavailable' | 'claim_retry_granted' | 'pit_opened' | 'retention_started' | 'retention_unproved' | 'retained_strict' | 'retained_scoped' | 'retained_history' | 'seal_strict_unavailable' | 'seal_moved' | 'delta_strict_missing' | 'delta_scoped_missing' | 'delta_overflow' | 'delta_unproven' | 'delta_changed' | 'delta_disjoint' | 'delta_stable' | 'source_final_pending' | 'opening_window_missing' | 'opening_parent_missing' | 'opening_originals_unavailable' | 'opening_ready' | 'disclosure_window_unproved' | 'disclosure_parent_unproved' | 'disclosure_keyword_changed' | 'disclosure_ready';
export type ObserveBookRank = (event: BookRankEvent) => void;
/** Request-local access to the SAME native consumer. This object is never serialized
 * or accepted as permission: every transition resolves the original native rows.
 */
export type PublicFilterCoveragePage = Readonly<{
    capture(plan: PublicCanonicalCaptureInput, snapshot: 'pit' | 'prepared'): Promise<PublicFilterConsumerCapture>;
    /** This mounted caller has selected an original first window and will query it on this page. */
    captureBookFirstWindow?(plan: PublicCanonicalCaptureInput, waitForRank?: BookRankWait, members?: readonly import('./stock-book-rank-window.ts').StockBookRankMember[], sealStockRank?: () => Promise<readonly import('./stock-book-rank-window.ts').StockBookRankMember[]>): Promise<PublicFilterConsumerCapture>;
    captureWitness?(): PublicFilterCaptureWitness | undefined;
    query(queried: PublicFilterQueriedObservation, refill?: PublicFilterConsumerRefill): Promise<PublicFilterConsumerQuery>;
    queryDiscovery(queried: PublicFilterQueriedObservation, refill?: PublicFilterConsumerRefill): Promise<DiscoveryConsumerQuery>;
    /** Private mounted Book selection. Finish or refill must settle this first window before publication. */
    queryBookFirstWindow?(queried: PublicFilterQueriedObservation): Promise<DiscoveryConsumerQuery>;
    /** Keep the complete first execution under its native expiry owner for independent continuation. */
    retainStockRank?(execution: string, consumed: number): import('./discovery-service.ts').BookRankWindowCursor | undefined;
    /** Persist each prefix before refill. The final window can seal its exact prefix in the same revision. */
    consume(execution: string, consumed: number, finalWindow?: boolean): Promise<void>;
    /** After all dependent reads, metadata and cursor construction, including empty exhaustion. */
    finish(checkBookDisclosure?: BookPageDisclosureCheck, bookDisposition?: BookPageDisposition, prepareBookPresentation?: BookPagePresentationClose, bookGroup?: StockBookPageFinal): Promise<void>;
    /** Abandons admission; it cannot stand in for finish or certify an uncertain child. */
    dispose(): Promise<void>;
    /** Whether the outer request must still close the exact observation after disposal. */
    mayCloseObservationOnFailure?(): boolean;
    /** Release this finished page's reference while closing its exhausted observation.
     * A lazy page exposes the operation only after opening its native page. */
    closeExhausted?: (() => Promise<void>) | undefined;
    /** Translate native refusal without treating an unknown serving error as authority. */
    failure(error: unknown): PublicFilterConsumerUnavailable;
}>;
type Opener = (context: PublicFilterConsumerContext, capture?: Extract<PublicFilterConsumerCapture, {
    status: 'captured';
}>, observeRank?: ObserveBookRank) => PublicFilterCoveragePage;
type HomeCustodyHandoff = (capture: Extract<PublicFilterConsumerCapture, {
    status: 'captured';
}>) => boolean;
/** Installed only by the real consumer factory, including its resource-owner wrapper. */
export declare function installPublicFilterCoveragePage(operations: PublicFilterConsumerOperations, open: Opener): void;
export declare function forwardPublicFilterCoveragePage(original: PublicFilterConsumerOperations, wrapper: PublicFilterConsumerOperations): void;
/** The worker can release local custody only of an actual independent native capture.
 * Its durable serving PIT claim continues to own recovery and retirement. */
export declare function installHomeCustodyHandoff(operations: PublicFilterConsumerOperations, handoff: HomeCustodyHandoff): void;
export declare function handHomeCustodyToPublisher(operations: PublicFilterConsumerOperations, capture: Extract<PublicFilterConsumerCapture, {
    status: 'captured';
}>): boolean;
export declare function openPublicFilterCoveragePage(operations: PublicFilterConsumerOperations, context: PublicFilterConsumerContext, capture?: Extract<PublicFilterConsumerCapture, {
    status: 'captured';
}>, observeRank?: ObserveBookRank): PublicFilterCoveragePage;
/** Each ID names an already planned native page. The Source statement resolves
 * every original binding and deadline before it retains a start for that page.
 */
export declare function withPublicFilterCoverageStarts<T>(pages: readonly Readonly<{
    context: PublicFilterConsumerContext;
    id: string;
}>[], run: () => Promise<T>): Promise<T>;
export declare function withPublicFilterCoverageStart<T>(context: PublicFilterConsumerContext, id: string, run: () => Promise<T>): Promise<T>;
export declare function publicFilterCoverageStart(context: PublicFilterConsumerContext): string | null;
/** Search installs the verdict only for the original observation and sealed execution. */
export declare function withBookRankFinalCuts<T>(context: PublicFilterConsumerContext, queried: PublicFilterQueriedObservation, execution: string, cuts: BookRankCopyCuts, run: () => Promise<T>): Promise<T>;
export declare function bookRankFinalCuts(context: PublicFilterConsumerContext, queried: PublicFilterQueriedObservation, execution: string): BookRankCopyCuts | undefined;
/** Carry the native stable seal directly into FINAL on the same role lease. */
export declare function withBookRankStableSeal<T>(context: PublicFilterConsumerContext, pool: Pool, client: PoolClient, queried: PublicFilterQueriedObservation, execution: string, seal: BookRankStableSeal, run: () => Promise<T>): Promise<T>;
export declare function bookRankStableSeal(context: PublicFilterConsumerContext, pool: Pool, client: PoolClient, queried: PublicFilterQueriedObservation, execution: string): BookRankStableSeal | undefined;
/** Only the exact native Source role may join its page's bounded transaction. */
export declare function withPublicFilterRoleClient<T>(context: PublicFilterConsumerContext, pool: Pool, client: PoolClient, run: () => Promise<T>, isolation?: 'READ COMMITTED' | 'REPEATABLE READ', genericPlans?: boolean): Promise<T>;
export declare function publicFilterRoleClient(context: PublicFilterConsumerContext, pool: Pool, isolation?: 'READ COMMITTED' | 'REPEATABLE READ'): PoolClient | undefined;
export declare function publicFilterRoleGenericPlans(context: PublicFilterConsumerContext, pool: Pool, client: PoolClient): boolean;
export {};
