import { type OpenSearch, type SearchRequestWork } from './opensearch.ts';
import { CALENDAR_INDEX_FORMAT, readCalendarIndexFormat } from './release-search-calendar.ts';
import { MAX_SUBJECT_GENERATIONS } from './generation-limit.ts';
export declare const SUBJECT_SORT_FORMAT = 1;
export { MAX_SUBJECT_GENERATIONS };
type SubjectIndexDefinition = Record<string, unknown>;
export declare const BOOK_RANK_ANALYSIS_FIELDS = "*.settings.index.analysis,*.mappings.properties.**.copy_to,*.mappings.properties.search_text";
export declare function hasBookRankAnalysis(settings: Record<string, unknown>, input: unknown): boolean;
/** A write is never retried: only a fresh bounded native observation can resolve its effect. */
export declare function observedWrite(write: () => Promise<unknown>, observe: () => Promise<boolean>, message: string): Promise<void>;
export declare function subjectIndexName(prefix: string, generation: number): string;
export declare function subjectAlias(prefix: string): string;
export declare function subjectIndexDefinition(): SubjectIndexDefinition;
export declare function createSubjectIndex(search: OpenSearch, prefix: string, generation: number, signal?: AbortSignal, primaryShards?: number): Promise<void>;
/** Allocation only; source exhaustion, replay, exact-key reconciliation and custody precede activation. */
export declare function createDiscoveryIndex(search: OpenSearch, prefix: string, generation: number, incarnation?: string, provisionBookRank?: boolean, birthAttempt?: string, primaryShards?: number): Promise<void>;
/** Observe the final allocation setting on an exact physical index. */
export declare function readIndexPrimaryShards(search: OpenSearch, index: string): Promise<number>;
/** Admit the canonical physical mapping; callers bind its persisted UUID separately. */
export declare function requireDiscoveryIndexFormat(search: OpenSearch, index: string): Promise<void>;
export declare function discoveryIndexName(prefix: string, generation: number): string;
export declare function discoveryAlias(prefix: string): string;
export declare function discoveryIndexUuid(search: OpenSearch, index: string, work?: SearchRequestWork): Promise<string>;
export type DiscoveryPhysicalIdentity = Readonly<{
    uuid: string;
    incarnation: string | null;
    calendarFormat: number | null;
    searchTextMapping?: unknown;
    oneServingCopy?: true;
    bookRankBirth?: string;
}>;
/** Read both native identity components from one physical index observation. */
declare function readPhysicalSearchIdentity(search: OpenSearch, index: string, alias?: string, options?: {
    work?: SearchRequestWork;
    timeoutMs?: number;
    observeResponse?(body: unknown): void;
    lexical?: boolean;
    requireDiscoveryFormat?: true;
    strictAlias?: true;
    servingCopies?: true;
    bookRankBirth?: true;
    bookRankAnalysis?: true;
}): Promise<DiscoveryPhysicalIdentity | null>;
export declare const readDiscoveryPhysicalIdentity: typeof readPhysicalSearchIdentity;
/** Bind the calendar coordinate version to the same physical observation as the native UUID. */
export declare function readCalendarPhysicalIndexUuid(search: OpenSearch, index: string, work?: SearchRequestWork): Promise<string>;
type DiscoveryPhysicalTarget = Readonly<{
    prefix: string;
    generation: number;
    uuid: string;
    incarnation: string;
}>;
export declare function currentDiscoveryAliasMatches(search: OpenSearch, target: DiscoveryPhysicalTarget): Promise<boolean>;
export declare function discoveryPhysicalTargetMatches(search: OpenSearch, target: DiscoveryPhysicalTarget, mode?: 'current' | 'historical' | 'canonical'): Promise<boolean>;
export declare function matchDiscoveryPhysicalTarget(search: OpenSearch, target: DiscoveryPhysicalTarget, mode?: 'current' | 'historical' | 'canonical', servingCopies?: true): Promise<DiscoveryPhysicalIdentity | null>;
type BookPhysicalRead = Readonly<{
    matches: boolean;
    bytes: number;
}>;
/** Each rank or FINAL cohort gets an independent physical observation after its enrollment closes. */
export declare function observeBookPhysicalTarget(search: OpenSearch, target: DiscoveryPhysicalTarget, phase: 'rank' | 'seal', deadline: number): Promise<BookPhysicalRead>;
/** Read the bounded name-sort writer format from one physical generation's native mapping metadata. */
export declare function readSubjectSortFormat(search: OpenSearch, prefix: string, generation: number): Promise<number | null>;
type SubjectMappingObservation = {
    metadata: Record<string, unknown>;
    sortFormat: number | null;
    calendarFormat: NonNullable<ReturnType<typeof readCalendarIndexFormat>>;
    creditFormat: 1;
    matchAtoms: boolean;
    activatedAt: string | null;
    ratingCompatible: boolean;
    searchTextMapping: unknown;
};
export declare function readSubjectMapping(search: OpenSearch, prefix: string, generation: number, mode?: 'current' | 'historical'): Promise<SubjectMappingObservation>;
/** Admit the ordinary Catalogue format and its analyzer on the terminal reader's physical allocation. */
export declare function readSubjectTerminalTextMapping(search: OpenSearch, index: string, uuid: string, work: SearchRequestWork): Promise<unknown>;
/** An interrupted rebuild can reuse its checkpoints only for this physical writer format. */
export declare function subjectRebuildFormatCurrent(search: OpenSearch, prefix: string, generation: number): Promise<boolean>;
/** Admit the canonical calendar mapping, independently of population readiness. */
export declare function readSubjectCalendarMappingFormat(search: OpenSearch, prefix: string, generation: number): Promise<typeof CALENDAR_INDEX_FORMAT>;
/** Admit the canonical credited-name mapping on the exact native target. */
export declare function readSubjectCreditMappingFormat(search: OpenSearch, prefix: string, generation: number): Promise<1 | null>;
export declare function readSubjectCalendarMappingFormatForIndex(search: OpenSearch, index: string): Promise<typeof CALENDAR_INDEX_FORMAT>;
/** Credit writes follow the immutable physical target mapping, never the mutable alias. */
export declare function readSubjectCreditMappingFormatForIndex(search: OpenSearch, index: string): Promise<1 | null>;
/** A calendar projection is searchable only after full population marked the exact physical UUID ready. */
export declare function readSubjectCalendarFormat(search: OpenSearch, prefix: string, generation: number): Promise<typeof CALENDAR_INDEX_FORMAT | null>;
/** The sort and calendar checks can share the opening mapping. The calendar marker still owns a live UUID check. */
export declare function readSubjectCalendarQueryFormat(search: OpenSearch, prefix: string, generation: number): Promise<{
    sortFormat: number | null;
    calendarFormat: typeof CALENDAR_INDEX_FORMAT | null;
    indexUuid: string | null;
}>;
/** Called only after the generation owner has proved complete population and reconciliation. */
export declare function markSubjectCalendarReady(search: OpenSearch, prefix: string, generation: number, expectedIncarnation?: string): Promise<string>;
/** Read the UUID of one immutable physical generation, never through its mutable alias. */
export declare function readSubjectIndexUuid(search: OpenSearch, prefix: string, generation: number): Promise<string>;
/** Historical generations retain their own layout until a new generation is published. */
export declare function hasSubjectNameOrder(search: OpenSearch, prefix: string, generation: number): Promise<boolean>;
export declare function readSubjectActivationTime(search: OpenSearch, prefix: string, generation: number): Promise<number | null>;
/** Set activation metadata once and admit it only after the exact complete mapping is observed. */
export declare function ensureSubjectActivationMetadata(search: OpenSearch, prefix: string, generation: number): Promise<number>;
/** Upgrade the old allocation default when a relay adopts a live generation. */
export declare function upgradeSearchRefreshInterval(search: OpenSearch, prefix: string, generation: number, family: 'subject' | 'discovery'): Promise<void>;
/** Scope the faster refresh to a cold publication and confirm its reset on the same physical allocation. */
export declare function setSubjectPublicationRefresh(search: OpenSearch, index: string, incarnation: string, preparing: boolean): Promise<void>;
/** Add rating sort fields to an existing generation without changing its analyzers or sort-key bounds. */
export declare function ensureSubjectRatingMapping(search: OpenSearch, prefix: string, generation: number): Promise<void>;
export declare function subjectGenerations(search: OpenSearch, prefix: string, work?: SearchRequestWork, signal?: AbortSignal): Promise<{
    generations: number[];
    active: number | null;
}>;
