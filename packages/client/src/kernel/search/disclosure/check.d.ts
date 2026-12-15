import { type FilterDocument, type FilterQualifier, type SpoilerThreshold, type FilterRelease } from '@rezics/filter';
import type { Release } from '@rezics/definitions';
import { type ConceptFilterExecution } from '../concept-browse-statements.ts';
import { type BookSourcePositions, type IndexedSubject, type RelationFacetMatch, type SubjectSource, type RetainedBookKeywordPage } from '../source.ts';
import type { Hit, FactClause } from './admission.ts';
export type { Hit, FactClause } from './admission.ts';
/** An inverse edge from a selected work to the candidate Character or Person. */
export type InverseRelationFacetProbe = {
    subject: string;
    source: string;
    property: string;
    qualifiers?: readonly FilterQualifier[];
    spoilerThreshold?: SpoilerThreshold;
};
export type CurrentRelationRelease = {
    digest: string;
    head: number;
    release: FilterRelease;
    definitions?: Release;
};
export type BookKeywordClose = Readonly<{
    now(): Promise<boolean>;
    onSnapshot: NonNullable<RetainedBookKeywordPage['revalidateOnSnapshot']>;
    originalAnchors?: true;
}>;
/** No release permission survives foreign disclosure I/O. Missing/replaced releases withhold the window. */
export declare function withCurrentRelationRelease<T>(observe: () => Promise<CurrentRelationRelease | null>, work: (release: FilterRelease, pin: CurrentRelationRelease) => Promise<T>, unavailable: T): Promise<T>;
/**
 * Execute inverse membership through the existing selected-value seek and same-statement matcher.
 * The selected source ids bound work independently of actor degree. No inbound sample, pooled
 * qualifiers, or second Boolean interpreter is introduced. This step is a witness search;
 * an undisclosed or exhausted forward window cannot certify an inverse negative.
 */
export declare function matchInverseRelationFacets(source: SubjectSource, partition: number, probes: readonly InverseRelationFacetProbe[], observe: () => Promise<CurrentRelationRelease | null>): Promise<RelationFacetMatch[]>;
/** A retired cut cannot supply an empty context list with a definitive end marker. */
export declare function matchStableInverseWindow(source: SubjectSource, partition: number, probes: readonly InverseRelationFacetProbe[], observe: () => Promise<CurrentRelationRelease | null>): Promise<RelationFacetMatch[] | null>;
/** Recheck candidates against current anchor snapshots; any failed read rejects the whole page. */
export declare function checkHits<NativeHit extends Hit>(source: SubjectSource, hits: readonly NativeHit[], clauses: ReadonlyMap<string, FactClause>, options?: {
    concurrency?: number;
    filter?: FilterDocument;
    relationProperties?: readonly string[];
    spoilerThreshold?: SpoilerThreshold;
    observeRelationRelease?: () => Promise<CurrentRelationRelease | null>;
    openingRelationRelease?: CurrentRelationRelease;
    conceptFilter?: ConceptFilterExecution;
    /** Return aligned three-valued matches for bounded internal preparation. */
    includeOutcomes?: boolean;
    /** Identify individual unresolved candidates after the shared observations close. */
    includeUnprovenCandidates?: true;
    /** A prefix window needs only names and scalar Book terms, but cannot consume a rejected live relation. */
    bookPrefix?: true;
    /** A ranked candidate superset can consume an authoritatively false predicate. */
    allowDefiniteRelationNonmatches?: true;
    /** Resolve both polarities over a complete intrinsic keyword window. */
    requireLiveKeyword?: true;
    /** A changed opening invalidates a prepared result, including its end marker. */
    requireStablePage?: true;
    /** Re-evaluate a stale indexed text hint against the current native Subject projection. */
    currentText?: (subject: IndexedSubject) => Promise<RelationFacetMatch>;
    /** Admit the current text of a qualified window in bounded physical analyzer groups. */
    currentTextBatch?: (subjects: readonly IndexedSubject[]) => Promise<readonly RelationFacetMatch[]>;
    /** The caller's text and presentation use only the catalogue term projection. */
    candidateTermsDeadline?: number;
    bookSourcePositions?: BookSourcePositions;
    retainBookKeywordClose?: true;
    /** The page will close all original candidates on its native ranked snapshot, or before ordinary consumption. */
    retainBookCandidateAnchors?: (keywords: RetainedBookKeywordPage) => boolean;
}): Promise<{
    passed: {
        hit: NativeHit;
        subject: IndexedSubject;
    }[];
    dropped: number;
    /** Aligned current predicate results for internal preparation consumers; false is definitive. */
    outcomes?: readonly RelationFacetMatch[];
    unprovenCandidates?: ReadonlySet<NativeHit>;
    relationRejected?: true;
    /** An eligible candidate has undecidable text; it cannot certify counts or a consumed continuation. */
    textRejected?: true;
    bookKeywordClose?: BookKeywordClose;
}>;
