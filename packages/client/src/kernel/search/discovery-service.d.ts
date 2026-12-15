import { type FilterRelease } from '@rezics/filter';
import { type TextNode } from './text.ts';
import type { PublicFilterSource } from '../semantic/index.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { type BookPageSummaryReader, type DiscoverySubjectRefusal, type SubjectHomePositionObservation } from './discovery-current.ts';
import type { ConceptFilterExecution } from './concept-browse-statements.ts';
import { type MixedDiscoveryRequest } from './discovery-request.ts';
import type { DiscoveryPage, DiscoveryReadContext, DiscoveryRegistry, DiscoveryOwnerRegistry, DiscoveryOmittedKind, DiscoveryUnionHit, DiscoveryEngineHit, DiscoveryEngineResult, DiscoveryKey } from './discovery.ts';
import type { DiscoverySearch } from './discovery-api.ts';
import type { IndexedSubject, RelationFacetMatch } from './source.ts';
import type { PublicFilterConsumerJob, PublicDiscoveryConsumerOperations, PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import { type SearchDisclosureApplication } from './disclosure-application.ts';
import { type BookPageDisclosureCheck } from './public-filter-coverage-page.ts';
import { type HomeOrderedRead } from './home-ordered-view.ts';
type Principal = 'anonymous' | `account:${string}`;
export type { DiscoverySearch } from './discovery-api.ts';
export type RetainedDiscoveryRead = Readonly<{
    search(): Promise<DiscoveryPage>;
    currentPrimaryCandidates(keys: readonly DiscoveryKey[]): Promise<readonly boolean[]>;
    currentSelectedCandidates(keys: readonly DiscoveryUnionHit['key'][]): Promise<readonly (DiscoveryUnionHit | undefined)[]>;
    finish(): Promise<void>;
    close(): Promise<void>;
}>;
export type RetainedDiscoverySearch = (principal: Principal, request: MixedDiscoveryRequest, context: DiscoveryReadContext) => Promise<RetainedDiscoveryRead>;
export type BookRankWindowCursor = Readonly<{
    queried: PublicFilterQueriedObservation;
    execution: string;
    consumed: number;
}>;
export type RankedBookWindow = Readonly<{
    hits: readonly DiscoveryEngineHit[];
    bookTerms: NonNullable<DiscoveryEngineResult['bookTerms']>;
    consumer: import('../semantic/public-filter-source-contract.ts').PublicFilterConsumer;
    physicalTarget: string;
    incarnation: string;
    retain(consumed: number): BookRankWindowCursor;
    finish(check: BookPageDisclosureCheck): Promise<void>;
}>;
type DiscoveryConfiguration = {
    disclosure?: SearchDisclosureApplication;
    stockBookRank?: true;
    consumer: PublicDiscoveryConsumerOperations;
    source: PublicFilterSource;
    keys: KeyRing;
    resolve(request: MixedDiscoveryRequest): Promise<{
        registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>;
        release: FilterRelease;
        digest: string;
        observeOmittedKinds?(): Promise<readonly DiscoveryOmittedKind[]>;
    }>;
    readTerminal?(plan: import('./discovery-api.ts').DiscoveryConsumerCaptureInput, pinnedBootstrap?: string): Promise<{
        hits: readonly DiscoveryEngineHit[];
        directory: string;
        generation: number;
        physicalTarget: string;
        incarnation: string;
        finish(): Promise<boolean>;
    } | undefined>;
    readBookRankWindow?(plan: import('./discovery-api.ts').DiscoveryConsumerCaptureInput, resume?: BookRankWindowCursor, ownerReadsFinished?: () => boolean): Promise<(Omit<RankedBookWindow, 'finish'> & {
        finishBook(): Promise<void>;
    }) | undefined>;
    terminalAsOf?(physical: {
        physicalTarget: string;
        incarnation: string;
    }, empty?: boolean): ReturnType<DiscoveryConfiguration['asOf']>;
    now(): number;
    openHomeOrder?(plan: import('./discovery-api.ts').DiscoveryConsumerCaptureInput, cursor: string | undefined, binding: import('./cursor.ts').SearchCursorBinding, now: number): Promise<HomeOrderedRead | undefined>;
    asOf(queried: PublicFilterQueriedObservation, empty?: boolean): Promise<string | import('./search-context.ts').SearchObservation>;
    prepareConceptFilter?(input: Readonly<{
        principal: string;
        request: unknown;
        filter: import('@rezics/filter').DiscoveryFilterDocument;
        limit: number;
        countCandidateLimit: number;
    }>): Promise<ConceptFilterExecution | undefined>;
    /** The installed text matcher only consumes public names, aliases and descriptions. */
    currentTextProjection?: 'terms';
    observeSubjectRefusal?(reason: DiscoverySubjectRefusal, home?: SubjectHomePositionObservation): void;
    currentTextMatches?: (physicalTarget: string, subject: IndexedSubject, query: TextNode) => Promise<RelationFacetMatch>;
    currentBookTextMatches?: (physicalTarget: string, subjects: readonly IndexedSubject[], query: TextNode) => Promise<readonly RelationFacetMatch[]>;
    readBookPageSummaries?: BookPageSummaryReader;
    bookCandidateChecksForPage?(checks: readonly BookPageDisclosureCheck[]): void;
    prepare?(job: PublicFilterConsumerJob): Promise<void>;
};
/** The public completed search and retained readers use the same native execution. The
 * rendezvous is after projection and cursor construction and BEFORE its terminal observation.
 * No capture, ledger or original cut is copied into the retaining caller.
 */
export declare function createRetainedDiscoverySearch(config: DiscoveryConfiguration): RetainedDiscoverySearch;
/** Actual retained consumer and Source are mandatory here. The mounted route may omit this provider while
 * native owner integration is absent, in which case it returns readiness before enumeration.
 */
export declare function createDiscoverySearch(config: DiscoveryConfiguration): DiscoverySearch;
