import { type SubjectPreviewDetails, type ArtworkTarget } from './subject-artwork.ts';
import type { AccessWorkAccounting } from '../access/work.ts';
import type { AnonymousSubjectRead } from '../access/anonymous-subject-read.ts';
import type { Release } from '@rezics/definitions';
import type { MediaImportRequest } from '@rezics/definitions/media-import';
import type { Pool, PoolClient } from 'pg';
import type { ContentCoverRef, ContentImportedFieldGroup } from './contract/domain-ports.ts';
import type { SubjectComponent } from './contract/subject-values.ts';
import type { SubjectSummaryObservation } from './contract/summaries.ts';
export type { SubjectSummaryObservation } from './contract/summaries.ts';
import type { SubjectReadingAuthorizationPort, SubjectReadingNativePort, SubjectReadingFenceTuple, SubjectReadingFence } from './contract/subject-reading.ts';
import type { ContextRecord } from './context.ts';
import { type CandidateSource } from './fences.ts';
import { type Access, type AccessCheck, type AccessClient, type Actor, type ReadDecisionEligibility, type ReadDecisions } from '../request/access.ts';
import { type FactRow, type Item } from './item.ts';
import { type BookSummaryPublicationInputs } from './book-summary-publication-inputs.ts';
import { type SelectedSynopsisInput, type SelectedSynopsisResult } from './selected-synopsis.ts';
import { type ReviewedPersonEndpoint, type ReviewedPersonSource } from './reviewed-person-identity.ts';
import type { readBookDisplayPoint } from './book-detail-display.ts';
import { loadRelated, readRelated as readRelatedNative, type readBookRelatedReference } from './related-subject-read.ts';
export type { RelatedState } from './related-subject-read.ts';
import { type ViewerActionBindings, type ViewerActionResource, type ViewerActionResources } from '../access/index.ts';
export type SubjectReadingRuntime = Readonly<{
    pool: Pool;
    access: Access;
    actor: Actor;
    routeKey: Uint8Array;
    deadline: number;
    clock: () => Date;
    work?: AccessWorkAccounting;
}>;
type SubjectDocumentRead = {
    document: {
        availability: string;
        subjectId: string;
        candidateId: string;
        digest: string;
        language: string;
    } | null;
    anchors: readonly {
        partition: {
            partitionNo: number;
        };
        epoch: number;
        position: bigint;
    }[];
} | null;
type SubjectCharacterDocumentsRead = {
    documents: Record<string, unknown>;
    anchors: readonly {
        partition: {
            partitionNo: number;
        };
        epoch: number;
        position: bigint;
    }[];
};
export type SubjectReadingPorts = SubjectReadingNativePort<SubjectReadingRuntime, Pool | Pick<PoolClient, 'query'>, Release, ContextRecord, SubjectDocumentRead, SubjectCharacterDocumentsRead, ContentCoverRef, SubjectFenceTuple, SubjectFence> & Readonly<{
    readBookRelatedReference?: typeof readBookRelatedReference;
    readBookDisplayPoint?: typeof readBookDisplayPoint;
    readPublishedBookSummary?(runtime: SubjectReadingRuntime, original: string, languages: readonly string[], digest: string, prepareDecisions: () => Promise<SubjectSummaryBatchAuthorizer>): Promise<SubjectSummary | undefined>;
}>;
type SubjectFenceTuple = SubjectReadingFenceTuple & {
    field_group: ContentImportedFieldGroup;
};
type SubjectFence = SubjectReadingFenceTuple & {
    field_group: ContentImportedFieldGroup;
} & SubjectReadingFence;
type YieldSubjectAdmission = <T>(wait: () => Promise<T>) => Promise<T>;
export type SubjectReadOptions = {
    anonymousDetail?: boolean;
    batchPrimary?: boolean;
    readPublishedBookSummary?: (original: string, digest: string) => Promise<SubjectSummary | undefined>;
    reviewIdentity?: ReviewedPersonSource;
    selectedSynopsis?: {
        input: SelectedSynopsisInput;
        admit: () => Promise<boolean>;
    };
    languages?: readonly string[];
    authorize?: SummaryDependencies['authorize'];
    prepareSummaryBatch?: () => Promise<SubjectSummaryBatchAuthorizer>;
    reuseSnapshotEvidence?: boolean;
    seen?: readonly SubjectComponent[];
    observeMissingCheckpoint?: boolean;
    deadline?: number;
    prepareAuthorization?: () => Promise<AccessCheck>;
    prepareAuthorize?: (id: string) => Promise<AccessCheck>;
    readAs?: <T>(read: () => Promise<T>) => Promise<T>;
    yieldAdmission?: YieldSubjectAdmission;
};
export type SubjectReadResult = {
    selectedSynopsis?: SelectedSynopsisResult;
    reviewedIdentity?: ReviewedPersonEndpoint | null;
    subject: Item;
    account: {
        id: string;
    } | null;
    summary: SubjectSummary | null;
    component: SubjectComponent;
};
export type SubjectSummaryReader = (deps: SummaryDependencies | SummaryReaderDependencies, ids: readonly string[], options?: SummaryReadOptions) => Promise<Map<string, DisplaySummary | null>>;
export type SubjectReadingPageRequest = {
    runtime: SubjectReadingRuntime;
    subject: string;
    context: string;
    languages: readonly string[];
    authorization: SubjectReadingAuthorizationPort<AccessCheck, YieldSubjectAdmission> & {
        prepareSummaryBatch: () => Promise<SubjectSummaryBatchAuthorizer>;
    };
    runNative: <T>(read: (yieldAdmission?: YieldSubjectAdmission) => Promise<T>) => Promise<T>;
    readAs: <T>(read: () => Promise<T>) => Promise<T>;
    seen: readonly SubjectComponent[];
    observeMissingCheckpoint?: boolean;
    selectedSynopsis?: SelectedSynopsisInput;
    reviewIdentity?: ReviewedPersonSource;
    includeViewerActions?: boolean;
    includeDocuments?: boolean;
    viewerActionBindings?: ViewerActionBindings;
};
export type SubjectReadingPageAnswer = {
    subject: Item;
    selectedSynopsis?: SelectedSynopsisResult;
    reviewedIdentity?: ReviewedPersonEndpoint | null;
    account: {
        id: string;
    } | null;
    summary: SubjectSummary | null;
    related: Record<string, {
        labels: Record<string, string>;
        redirect?: string;
        type?: string;
        types?: string[];
        cover?: CoverSummary | null;
    }>;
    documents?: Record<string, unknown>;
    viewerActions?: {
        state: 'available';
        actions: {
            action: string;
            operations: string[];
        }[];
    } | {
        state: 'unavailable';
    };
};
export type SubjectReadingPageResult = {
    kind: 'not-found';
} | {
    kind: 'redirect';
    from: string;
    to: string;
} | {
    kind: 'answer';
    answer: SubjectReadingPageAnswer;
    revision: number;
    anchors: readonly SubjectComponent[];
    private: boolean;
};
export type CoverSummary = {
    media: string;
    width: number;
    height: number;
    placeholder: {
        thumbhash: string;
        color: string;
    };
    variants: {
        format: 'avif' | 'webp';
        width: number;
    }[];
    focalPoint: {
        x: number;
        y: number;
    } | null;
    credit: MediaImportRequest['credit'];
};
export type SubjectSummary = {
    id: string;
    type: string;
    types: string[];
    label: {
        value: string;
        language: string;
    } | null;
    creativeWork: boolean;
    cover: CoverSummary | null;
};
export type DisplaySummary = SubjectSummary & {
    date?: string;
};
export type SummaryReadOptions = {
    /** Explicit opt-in for the bounded preview reader only. Keys are admitted terminal identities. */
    artwork?: Map<string, SubjectPreviewDetails>;
    artworkTarget?: ArtworkTarget;
    languages?: readonly string[];
    publicationDateFor?: ReadonlySet<string>;
    /** Internal Discovery composition, called only on the successful anonymous Summary snapshot. */
    observeBookSummaries?: (summaries: ReadonlyMap<string, DisplaySummary | null>, lookahead: string | undefined, client: AccessClient) => Promise<void>;
};
export type BookPageSummaryOptions = Pick<SummaryReadOptions, 'languages' | 'observeBookSummaries'> & {
    limit: number;
    retainClose?: true;
};
export type BookPageSummaries = {
    /** One entry per input. The membership-only position has no display summary. */
    summaries: ReadonlyMap<string, DisplaySummary | null>;
    /** A native allowed Book at which to stop before consuming its raw position. */
    lookahead?: string;
    /** Recheck a rebuilt page on the caller's final native snapshot. */
    prepareClose?(): Promise<(client: AccessClient) => Promise<boolean>>;
};
/** A merged original keeps its id; its summary is the survivor's and `redirect` names that survivor. */
export type RelatedSubjectSummary = SubjectSummary & {
    redirect?: string;
};
export type SummaryDependencies = {
    /** Compatibility input; the executor binds the live same-pool snapshot, never a pool.query facade. */
    client: Pick<PoolClient, 'query'>;
    pool: Pool;
    /** Trusted server routing configuration; never selected by the reader. */
    routeKey: Uint8Array;
    deadline?: number;
    /** The active release, resolved once by the caller for the whole page. */
    release: Release;
    authorize: (client: Pick<PoolClient, 'query'>, id: string, batch: readonly string[]) => Promise<boolean>;
    /** Prepare the ordinary permission formula for rows proven visible on its read snapshot. */
    prepareSnapshotDecisions?: () => Promise<SubjectSummaryBatchAuthorizer>;
    /** Reader suitability policy. Withholding an image never withholds the subject. */
    maySeeCover?: (media: string, subject: string) => boolean;
};
export type SummaryReaderDependencies = {
    pool: Pool;
    routeKey: Uint8Array;
    access: Access;
    actor: Actor;
    deadline: number;
    work?: AccessWorkAccounting;
    maySeeCover?: SummaryDependencies['maySeeCover'];
};
type SummaryAuthorize = SummaryDependencies['authorize'];
export type SubjectSummaryBatchAuthorizer = ((client: AccessClient, ids: readonly string[], eligibility?: ReadDecisionEligibility) => Promise<ReadonlyMap<string, boolean>>) & {
    anonymousSubjectRead?: AnonymousSubjectRead;
};
export declare function canBatchSummaryDecisions({ access, work }: Pick<SummaryReaderDependencies, 'access' | 'work'>): boolean;
export declare function prepareSummaryDecisions(deps: Pick<SummaryReaderDependencies, 'access' | 'actor' | 'pool' | 'deadline'>, prepared?: Promise<ReadDecisions>): Promise<SubjectSummaryBatchAuthorizer>;
export type SummaryCoverState = 'available' | 'absent' | 'concealed';
export type SummaryObservationOptions = {
    languages?: readonly string[];
    displayFallback?: boolean;
    /** Reproject all originals and compare exact native witnesses if their home positions advance. */
    exactSubjectCurrentness?: boolean;
};
type BookSummaryProjection = {
    languages: readonly string[];
    summary: SubjectSummary;
    inputs: BookSummaryPublicationInputs;
    coverState: SummaryCoverState;
};
/** Preserve the callable related-read adapter, and expose preparation to the batch owner.
 * Preparation never runs while the final snapshot is checked out. Only the returned
 * native checks execute on that snapshot; no allow decision is retained.
 */
export declare function summaryAuthorization(prepare: (id: string, batch: readonly string[]) => Promise<AccessCheck>, prepareBatch?: () => Promise<SubjectSummaryBatchAuthorizer>): SummaryAuthorize;
type RepresentativeSlots = ReadonlyMap<string, NonNullable<BookSummaryPublicationInputs['representatives']>>;
/** The caller has already checked Access, Definitions and representative slots on this snapshot. */
export declare function sameBookSummarySelections(client: AccessClient, slots: RepresentativeSlots, books: readonly {
    original: string;
    languages: readonly string[];
    label: SubjectSummary['label'];
    inputs: BookSummaryPublicationInputs;
}[], editions: readonly {
    id: string;
    media: string | null;
}[]): Promise<boolean>;
declare function readBookSummaryPublications(ports: SubjectReadingPorts, deps: SummaryReaderDependencies, original: string, profiles: readonly (readonly string[])[]): Promise<BookSummaryProjection[]>;
export type SubjectReadRow = {
    has_global_properties: boolean | null;
    has_published_book_summary: boolean | null;
    has_members: boolean;
    native_revision: boolean | null;
    id: string;
    account: string | null;
    redirect: string | null;
    type: string;
    revision: number;
    security_revision: string;
    release: string;
    fact_revision: number | null;
    fact_release: string | null;
    fact_source: CandidateSource | null;
    slot_id: string | null;
    log_seq: number | null;
    operation: FactRow['operation'] | null;
    kind: FactRow['kind'] | null;
    language: string | null;
    property: string | null;
    statement_id: string | null;
    body: unknown;
};
export type SubjectCorrectionActions = {
    state: 'available';
    actions: {
        action: string;
        operations: string[];
    }[];
} | {
    state: 'concealed' | 'stale' | 'unavailable';
};
export type SubjectCorrectionActionsInput = {
    pool: Pool;
    access: Access;
    bindings: ViewerActionBindings;
    actor: Actor;
    clock: () => Date;
    subject: string;
    type: string;
    revision: number;
    deadline: number;
};
export type SubjectReadingApplication = Readonly<{
    readSubject(pool: Pool, id: string, authorize: (client: PoolClient) => Promise<boolean>, context: string, routeKey: Uint8Array, options?: SubjectReadOptions): Promise<SubjectReadResult | null>;
    readSubjectSummaries: SubjectSummaryReader;
    readBookPageSummaries(deps: SummaryReaderDependencies, ids: readonly string[], options: BookPageSummaryOptions): Promise<BookPageSummaries>;
    readBookSummaryPublications(deps: SummaryReaderDependencies, original: string, profiles: readonly (readonly string[])[]): ReturnType<typeof readBookSummaryPublications>;
    readSubjectSummaryObservation: (deps: SummaryReaderDependencies, ids: readonly string[], options?: SummaryObservationOptions) => Promise<SubjectSummaryObservation>;
    readSubjectCorrectionActions(input: SubjectCorrectionActionsInput): Promise<SubjectCorrectionActions>;
    readRelated: typeof readRelatedNative;
    loadRelated(client: object, ids: readonly string[]): ReturnType<typeof loadRelated>;
    readPage(input: SubjectReadingPageRequest): Promise<SubjectReadingPageResult>;
}>;
/** Build one read application from explicit Semantic and current Content capabilities. */
export declare function createSubjectReadingApplication(ports: SubjectReadingPorts): SubjectReadingApplication;
/** Shared native evidence for ordinary subject disclosure and personal batches. */
export declare function readSubjectPublicStates(client: AccessClient, ids: readonly string[]): Promise<{
    id: string;
    type: string;
    visibility: "visible" | "hidden" | "taken_down";
    security_revision: string;
}[]>;
/** Register generic Subject disclosure and the released catalogue, including namespaced Types. */
export declare function subjectViewerActionResources(): ViewerActionResources;
/** Native Context resolver shares the exact directory lifecycle reader; candidates and creators never grant. */
export declare const contextViewerActionResource: ViewerActionResource;
