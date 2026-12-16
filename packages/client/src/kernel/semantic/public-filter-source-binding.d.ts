import { type NamedBookPagePlan } from './public-filter-coverage-population.ts';
import { type CommandTransaction } from '../command/command.ts';
import { type ColdEnrollmentRequest, type PreparedEnrollmentRange } from './public-filter-coverage-baseline.ts';
import type { Pool } from 'pg';
import type { Access } from '../access/index.ts';
import { type AccountDiscoveryRepairObservation } from '../access/account-discovery-source.ts';
import type { DiscoveryConsumerCaptureInput, PublicCanonicalCaptureInput, PublicFilterConsumerCaptureInput, PublicSuggestionCaptureInput } from '../search/index.ts';
import type { PublicFilterCost, PublicFilterDependencyKey, PublicFilterProjectionMeaning, PublicFilterSource, PublicFilterConsumer, PublicFilterProjectionObservation, PublicFilterProjectionPage, PublicFilterRepairLocator, PrivacyReductionStart, PrivacyReductionObservation, PrivacyReductionObservationRequest } from './public-filter-source-contract.ts';
import type { BookPitAdoptionBinding, NativeSourceBindingPorts, PublicFilterConsumerContext, PublicFilterConsumerUnavailable, PublicFilterQueriedObservation, SourceBindingBookRegistrationReplay, SourceBindingCustodyDefinition, SourceBindingCustodyExecution, SourceBindingRepairSettlement, SourceBindingFailureReason, RankedBookPitOwner } from './source-binding-port.ts';
/** Agreed additive native binding handoff. The Source producer owns all implementation. */
export type JoinedPopulationRequest = Readonly<{
    kind: 'queried';
    phase: 'start' | 'status';
    queried: PublicFilterQueriedObservation;
}> | Readonly<{
    kind: 'queried';
    phase: 'final';
    queried: PublicFilterQueriedObservation;
    execution: string;
}>;
/** Same native head reader, with one role snapshot for an admitted set of Book pages. */
export type PagePopulationRequest = Readonly<{
    kind: 'page';
    members: readonly Extract<PrivacyReductionObservationRequest, {
        kind: 'population';
    }>[];
}>;
export interface PublicFilterNativeSource extends PublicFilterSource {
    resolvePublicFilterDefinition(request: Readonly<{
        meaning: PublicFilterProjectionMeaning;
        capture: PublicCanonicalCaptureInput;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        status: 'bound';
        definition: SourceBindingCustodyDefinition<PublicCanonicalCaptureInput>;
        cost: PublicFilterCost;
    }> | PublicFilterConsumerUnavailable>;
    readPrivacyReductionHeads(request: PagePopulationRequest): Promise<readonly PrivacyReductionObservation[]>;
    readPrivacyReductionHeads(request: PrivacyReductionObservationRequest): Promise<PrivacyReductionObservation>;
    readPrivacyReductionHeads(request: JoinedPopulationRequest, context: PublicFilterConsumerContext): Promise<PrivacyReductionObservation>;
}
export type NativePublicSource = Readonly<{
    id: string;
    partition: number;
    epoch: number;
    configuration: string;
}>;
/** Immutable root input. Refill size/frontier belongs to Search's retained execution lineage. */
export type PublicFilterSourceCaptureInput = PublicFilterConsumerCaptureInput | DiscoveryConsumerCaptureInput | PublicSuggestionCaptureInput;
export type PublicSourceCaptureInput = PublicFilterSourceCaptureInput;
export type PublicFilterSourceDefinition = Readonly<{
    source: NativePublicSource;
    readDefinition: string;
    meaning: PublicFilterProjectionMeaning;
    capture: PublicFilterSourceCaptureInput;
    dependencyKeys: readonly PublicFilterDependencyKey[];
}>;
export type PublicFilterBindingFailure = Readonly<{
    status: 'unready' | 'unavailable';
    reason: SourceBindingFailureReason;
    /** Fixed native Book withdrawal reason, including a recognized pending copy. */
    withdrawalGate?: string;
    cost: PublicFilterCost;
}>;
export type PublicFilterSourceBinding = Readonly<{
    /** Older basic bindings have no repair producer. Native bootstrap bindings always provide this method. */
    readRepairStep?(request: NativeSourceRepairStepRead, context: PublicFilterConsumerContext): Promise<NativeSourceRepairStepVerification>;
    readRepairReceipt?(request: NativeSourceRepairRead, context: PublicFilterConsumerContext): Promise<NativeSourceRepairVerification>;
    beginTerminalDiscovery?(request: Readonly<{
        source: PublicFilterSource;
        meaning: PublicFilterProjectionMeaning;
        capture: DiscoveryConsumerCaptureInput;
        target: string;
        incarnation: string;
        allocation: string;
        pinnedBootstrap?: string;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        start: object;
        directory: string;
        observe(receipt: object): Promise<(() => Promise<boolean>) | undefined>;
    }> | undefined>;
    beginTerminalSubject?(request: Readonly<{
        source: PublicFilterSource;
        meaning: PublicFilterProjectionMeaning;
        capture: PublicFilterConsumerCaptureInput | PublicSuggestionCaptureInput;
        scopedSuggestion?: true;
        target: string;
        incarnation: string;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        start: object;
        observe(receipt: object): Promise<(() => Promise<boolean>) | undefined>;
    }> | undefined>;
    /** Attach a visitor request and qualify its sole opener before releasing the transaction. */
    beginBookRequest?(request: Readonly<{
        source: PublicFilterSource;
        meaning: PublicFilterProjectionMeaning;
        capture: DiscoveryConsumerCaptureInput;
        target: Readonly<{
            prefix: string;
            generation: number;
            uuid: string;
            incarnation: string;
        }>;
        prepareOpen(registration: string, bootstrap: PublicSourceBootstrap, attachedInputKeys: number): Readonly<{
            work: string;
            scoped: boolean;
            retryPendingRank?: true;
            terms?: {
                counts: readonly [number, number];
                slot: number;
            };
        } | {
            reason: PublicFilterConsumerUnavailable['reason'];
        }>;
    }>, context: PublicFilterConsumerContext): Promise<(Extract<NativePublicFilterPreparation, {
        status: 'begun';
    }> & {
        rankedOpen: Readonly<({
            rankedOwner: RankedBookPitOwner;
        } | {
            retry: () => Promise<RankedBookOpen | PublicFilterBindingFailure>;
        }) & {
            cost: PublicFilterCost;
        }>;
    }) | Readonly<{
        status: 'not_covered';
        cost: PublicFilterCost;
    }> | Readonly<{
        status: 'rank_unavailable';
        reason: PublicFilterConsumerUnavailable['reason'];
        cost: PublicFilterCost;
    }> | PublicFilterBindingFailure>;
    /** Read an already retained definition through the current Source owner. */
    readDefinition?(request: Readonly<{
        source: PublicFilterSource;
        id: string;
    }>, context: PublicFilterConsumerContext): ReturnType<PublicFilterSourceBinding['resolve']>;
    resolve(request: Readonly<{
        source: PublicFilterSource;
        meaning: PublicFilterProjectionMeaning;
        capture: PublicFilterSourceCaptureInput;
        readOnly?: boolean;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        status: 'resolved';
        definition: PublicFilterSourceDefinition;
        cost: PublicFilterCost;
    }> | PublicFilterBindingFailure>;
    join(request: Readonly<{
        queried: PublicFilterQueriedObservation;
        execution?: string;
        /** The mixed page protocol checks current coverage at START and FINAL. */
        mixedCoveragePage?: true;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        status: 'joined';
        bookPopulation?: string;
        bookRequest?: BoundBookRequest;
        definition: PublicFilterSourceDefinition;
        queried: PublicFilterQueriedObservation;
        covered: PrivacyReductionStart;
        execution: SourceBindingCustodyExecution | null;
        cost: PublicFilterCost;
    }> | PublicFilterBindingFailure>;
}>;
/** Source-owned bootstrap state; the consumer and retained observation remain Search-owned. */
type BoundBookRequest = Readonly<{
    capture: DiscoveryConsumerCaptureInput;
    encoded: string;
}>;
export type PublicSourceBootstrap = Readonly<{
    id: string;
    definition: PublicFilterSourceDefinition;
    consumer: PublicFilterConsumer;
    snapshot: 'pit' | 'prepared';
    covered: PrivacyReductionStart;
    /** An immutable parent job for this serving cut, resolved through native coverage. */
    coveragePublication?: string;
    /** Scheduling hint only. Grouped Source roles independently verify all persisted controls. */
    bookPopulation?: string;
    bookRequest?: BoundBookRequest;
}>;
export type PublicSourceBootstrapResult = Readonly<{
    status: 'begun';
    bootstrap: PublicSourceBootstrap;
    cost: PublicFilterCost;
}> | PublicFilterBindingFailure;
export type PublicSourceBootstrapRecovery = Readonly<{
    status: 'begun';
    bootstrap: PublicSourceBootstrap;
    queried: null;
    cost: PublicFilterCost;
}> | Readonly<{
    status: 'adopted';
    bootstrap: PublicSourceBootstrap;
    queried: PublicFilterQueriedObservation;
    cost: PublicFilterCost;
}> | Readonly<{
    status: 'pending';
    cost: PublicFilterCost;
}> | PublicFilterBindingFailure;
declare const nativeSourceRepairReceipt: unique symbol;
/** Durable original-module locator. Its fields locate evidence; none certifies completion. */
export type NativeSourceRepairLocator = Readonly<{
    bootstrap: string;
    execution: string;
    step: string;
    locatorDigest: string;
}>;
export type NativeSourceRepairReceipt = NativeSourceRepairLocator & Readonly<{
    [nativeSourceRepairReceipt]: true;
}>;
export type NativeSourceRepairRead = Readonly<{
    receipt: NativeSourceRepairLocator;
    queried: PublicFilterQueriedObservation;
    execution: string;
}>;
/** Exact retained native successor request. Locators identify Source evidence; they confer no authority. */
export type NativeSourceRepairStepRead = Readonly<{
    bootstrap: string;
    queried: PublicFilterQueriedObservation;
    execution: string;
    predecessor: string | null;
    /** A continuation funded for a Subject home scan only. */
    scanOnly?: true;
}>;
export type NativeSourceRepairStepVerification = Readonly<{
    status: 'verified';
    step: string;
    predecessor: string | null;
    frontier: string | null;
    complete: boolean;
    receipts: readonly NativeSourceRepairLocator[];
    cost: PublicFilterCost;
}> | PublicFilterBindingFailure;
export type NativeSourceRepairVerification = Readonly<{
    status: 'verified';
    repair: PublicSourceRepair;
    cost: PublicFilterCost;
}> | PublicFilterBindingFailure;
export type PublicSourceRepair = Readonly<{
    kind: 'local' | 'foreign';
    locator: PublicFilterRepairLocator;
    source: PublicFilterProjectionObservation;
    projection: PublicFilterProjectionPage;
    receipt: NativeSourceRepairReceipt;
}>;
export type PublicSourceRepairPage = Readonly<{
    status: 'progress';
    repairs: readonly PublicSourceRepair[];
    frontier: string;
    cost: PublicFilterCost;
}> | Readonly<{
    status: 'complete';
    repairs: readonly PublicSourceRepair[];
    frontier: null;
    cost: PublicFilterCost;
}> | PublicFilterBindingFailure;
export type NativeBookPreparation = {
    source: PublicFilterSource;
    meaning: PublicFilterProjectionMeaning;
    capture: PublicFilterSourceCaptureInput;
    consumer: PublicFilterConsumer;
    snapshot: 'pit' | 'prepared';
    definition: PublicFilterSourceDefinition;
    inputLimit: number;
};
export type PublicFilterSourceBootstrapBinding = PublicFilterSourceBinding & Readonly<{
    readRepairStep(request: NativeSourceRepairStepRead, context: PublicFilterConsumerContext): Promise<NativeSourceRepairStepVerification>;
    /** Acyclic Source verification. Reads basic Search custody, never Search settlement. */
    readRepairReceipt(request: NativeSourceRepairRead, context: PublicFilterConsumerContext): Promise<NativeSourceRepairVerification>;
    begin(request: Readonly<{
        source: PublicFilterSource;
        meaning: PublicFilterProjectionMeaning;
        capture: PublicFilterSourceCaptureInput;
        consumer: PublicFilterConsumer;
        snapshot: 'pit' | 'prepared';
    }>, context: PublicFilterConsumerContext): Promise<PublicSourceBootstrapResult>;
    adopt(request: Readonly<{
        bootstrap: string;
        queried: PublicFilterQueriedObservation;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        status: 'adopted';
        bootstrap: PublicSourceBootstrap;
        queried: PublicFilterQueriedObservation;
        cost: PublicFilterCost;
    }> | PublicFilterBindingFailure>;
    /** Fence only an expired, unadopted serving observation before Search drains its original physical copies. */
    fenceExpiredRegistration?(request: Readonly<{
        bootstrap: string;
        registration: string;
        work: string;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        status: 'fenced' | 'pending';
        cost: PublicFilterCost;
    }> | PublicFilterBindingFailure>;
    /** Finish the original Search handoff after Source committed adoption and its serving request ended. */
    releaseAdoptedRegistration?(request: Readonly<{
        bootstrap: string;
        registration: string;
        observation: string;
        work: string;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        status: 'released' | 'pending';
        cost: PublicFilterCost;
    }> | Readonly<{
        status: 'closing';
        observations: readonly PublicFilterQueriedObservation[];
        cost: PublicFilterCost;
    }> | PublicFilterBindingFailure>;
    abort(request: Readonly<{
        bootstrap: string;
        closedPreparation?: Readonly<{
            registration: string;
            observation: string;
            work: string;
            populationJob?: string;
        }>;
    }>, context: PublicFilterConsumerContext): Promise<Readonly<{
        status: 'aborted' | 'pending';
        cost: PublicFilterCost;
    }> | PublicFilterBindingFailure>;
    recover(request: Readonly<{
        bootstrap: string;
    }>, context: PublicFilterConsumerContext): Promise<PublicSourceBootstrapRecovery>;
    repairPage(request: Readonly<{
        bootstrap: string;
        queried: PublicFilterQueriedObservation;
        execution: string;
        frontier: string | null;
        inputLimit: number;
        /** Separate home-scan allowance for the original Subject publication. */
        homeLimit?: number;
        /** Also fund one bounded scan of immutable held cut pages. */
        compactSubjectCuts?: true;
        scanOnly?: true;
    }>, context: PublicFilterConsumerContext): Promise<PublicSourceRepairPage>;
    settleMixed?(request: Readonly<{
        bootstrap: string;
        queried: PublicFilterQueriedObservation;
        execution: string;
    }>, context: PublicFilterConsumerContext, spent: PublicFilterCost & Readonly<{
        bytes: number;
    }>): Promise<Awaited<ReturnType<PublicFilterSourceBinding['join']>> & {
        advanced?: boolean;
    }>;
    settle(request: Readonly<{
        bootstrap: string;
        queried: PublicFilterQueriedObservation;
        execution: string;
    }>, context: PublicFilterConsumerContext, spent?: PublicFilterCost & Readonly<{
        bytes: number;
    }>): Promise<Awaited<ReturnType<PublicFilterSourceBinding['join']>> & {
        advanced?: boolean;
    }>;
}>;
/** Original Source operands retained for one Search generation job. No engine state is copied. */
export type NativePublicFilterPublication = Readonly<{
    job: string;
    bootstrap: string;
    queried: PublicFilterQueriedObservation;
    execution: string;
}>;
export type NativePublicFilterPublicationRequest = NativePublicFilterPublication | Readonly<{
    job: string;
}>;
type NativePublicationSpent = Readonly<Pick<BindingCost, 'inputKeys' | 'bytes'>>;
export type NativePublicFilterPublicationCompletion = Readonly<{
    status: 'pending';
    publication: NativePublicFilterPublication;
    reason: PublicFilterBindingFailure['reason'];
    advanced?: boolean;
    ackAttempted?: true;
    cost: PublicFilterCost;
}> | Readonly<{
    status: 'complete';
    publication: NativePublicFilterPublication;
    definition: PublicFilterSourceDefinition;
    covered: PrivacyReductionStart;
    execution: NonNullable<Extract<Awaited<ReturnType<PublicFilterSourceBinding['join']>>, {
        status: 'joined';
    }>['execution']>;
    observation: Extract<PrivacyReductionObservation, {
        status: 'observed';
    }>;
    terminal: Readonly<{
        step: string;
        root: string;
    }>;
    settlement: SourceBindingRepairSettlement;
    cost: PublicFilterCost;
}> | PublicFilterBindingFailure;
/** Resolve the persisted original job/cut, then independently read its native completion.
 * Search calls this from its existing publication writer fence. The result grants no activation.
 */
/** Public constructor resolves through the application installed by Semantic composition. */
export declare function createPublicFilterSourceBinding(pool: Pool, routing: Uint8Array, access: Access): PublicFilterSourceBootstrapBinding;
export declare function readNativePublicFilterPublicationCompletion(binding: PublicFilterSourceBinding, request: NativePublicFilterPublicationRequest, context: PublicFilterConsumerContext, spent?: NativePublicationSpent): Promise<NativePublicFilterPublicationCompletion>;
/** Internal native preparation handoff; the bootstrap remains the original persisted Source cut. */
type SubjectEnrollment = Readonly<{
    consumer: PublicFilterConsumer;
    source: PublicFilterSourceDefinition['source'];
    registration: {
        partition: number;
        id: string;
    };
    capturingOnly?: true;
}>;
type PublishedCoverageMode = true | 'reconcile' | 'independent-pit' | 'discovery-book-pit' | 'discovery-book-attach-only';
type RankedBookWorkParts = (claim: string) => readonly [string, string] | undefined;
type RankedBookOpen = Readonly<{
    unopened: boolean;
    cost: PublicFilterCost;
    rankPending?: true;
    rankedOwner?: RankedBookPitOwner;
}>;
type NativePreparationInput = (Parameters<PublicFilterSourceBootstrapBinding['begin']>[0] & Readonly<{
    inputLimit?: number;
    usePublishedCoverage?: PublishedCoverageMode;
    definition?: PublicFilterSourceDefinition;
    bookRegistrationReplay?: SourceBindingBookRegistrationReplay;
    rankedBookWorkParts?: RankedBookWorkParts;
}>) | Readonly<{
    bootstrap: string;
    inputLimit?: number;
    subjectEnrollment?: SubjectEnrollment;
    coldEnrollment?: ColdEnrollmentRequest;
    recovery?: PublicSourceBootstrapRecovery;
}>;
export type FreshPitTransfer = (queried: PublicFilterQueriedObservation, previousWork: string, adoptedWork: string, page?: Readonly<{
    context: PublicFilterConsumerContext;
    plan(handoffCost: PublicFilterCost): Promise<void>;
}>) => Promise<{
    transferred: boolean;
    cost: PublicFilterCost;
    started?: PrivacyReductionObservation;
} | PublicFilterBindingFailure>;
export type FreshPitBookAdoption = Readonly<{
    binding: BookPitAdoptionBinding;
    start(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext, plan: NamedBookPagePlan): Promise<PrivacyReductionObservation>;
}>;
export declare const openRankedBookPitClaim: {
    name: string;
    text: string;
};
export declare const openScopedBookPitClaim: {
    name: string;
    text: string;
};
export type NativePublicFilterPreparation = (Extract<PublicSourceBootstrapResult, {
    status: 'begun';
}> & {
    enrollmentAdvanced?: true;
    freshPit?: Readonly<{
        independent?: true;
        transfer?: FreshPitTransfer;
        bookAdoption?: FreshPitBookAdoption;
        withdrawnDiscoveryBooks?: readonly string[];
        attachedRank?: RankedBookOpen;
        unopened(initialWork?: string, rankedBook?: true | 'scoped'): Promise<RankedBookOpen | PublicFilterBindingFailure>;
        adopt(queried: PublicFilterQueriedObservation): ReturnType<PublicFilterSourceBootstrapBinding['adopt']>;
    }>;
}) | PublicFilterBindingFailure | Readonly<{
    status: 'repairing';
    bootstrapId: string;
    cost: PublicFilterCost;
}> | Readonly<{
    status: 'preparing';
    bootstrap: PublicSourceBootstrap;
    enrollmentAdvanced: boolean;
    cost: PublicFilterCost;
}>;
type NativePreparationResult = NativePublicFilterPreparation | Readonly<{
    status: 'enrollment-sealed';
    cost: PublicFilterCost;
}> | Readonly<{
    status: 'ranges-prepared';
    ranges: readonly PreparedEnrollmentRange[];
    cost: BindingCost;
}> | Readonly<{
    status: 'range-adopted' | 'range-pending';
    cost: BindingCost;
}>;
type SubjectRepairWriterObligation = Pick<PublicFilterProjectionObservation, 'subject' | 'partition' | 'epoch' | 'position'>;
type NativeRepairEvidence = Readonly<{
    repairs: readonly PublicSourceRepair[];
    account: AccountDiscoveryRepairObservation | null;
    subject?: SubjectRepairWriterObligation;
    nextScan?: Readonly<{
        inputKeys: number;
        bytes: number;
    }>;
}>;
export declare function nativePublicFilterRepairEvidence(binding: PublicFilterSourceBinding, step: Extract<NativeSourceRepairStepVerification, {
    status: 'verified';
}>): NativeRepairEvidence | undefined;
type NativeRepairStartInput = Readonly<{
    bootstrap: string;
    queried: PublicFilterQueriedObservation;
    publicationJob?: string;
}>;
type RepairAccountReadPlan = Readonly<{
    ids: readonly string[];
    charge(cost?: PublicFilterCost): void;
}>;
/** Share the immutable execution join within an independent Search settlement.
 * Each Source step still checks its predecessor, owner data and current cut.
 */
export declare function withNativePublicFilterRepairReadBatch<T>(binding: PublicFilterSourceBinding, input: Omit<NativeSourceRepairStepRead, 'predecessor'>, context: PublicFilterConsumerContext, read: () => Promise<T>, accounts?: RepairAccountReadPlan): Promise<T>;
export declare function hasNativePublicFilterRepair(binding: PublicFilterSourceBinding): boolean;
export declare function joinNativePublicFilterRepair(binding: PublicFilterSourceBinding, request: Parameters<PublicFilterSourceBinding['join']>[0], context: PublicFilterConsumerContext): Promise<Readonly<{
    status: 'unready' | 'unavailable';
    reason: SourceBindingFailureReason;
    /** Fixed native Book withdrawal reason, including a recognized pending copy. */
    withdrawalGate?: string;
    cost: PublicFilterCost;
}> | Readonly<{
    status: 'joined';
    bookPopulation?: string;
    bookRequest?: BoundBookRequest;
    definition: PublicFilterSourceDefinition;
    queried: PublicFilterQueriedObservation;
    covered: PrivacyReductionStart;
    execution: SourceBindingCustodyExecution | null;
    cost: PublicFilterCost;
}> | null>;
export declare function readNativePublicFilterAccountRepair(binding: PublicFilterSourceBinding, request: NativeSourceRepairStepRead, context: PublicFilterConsumerContext): Promise<Readonly<{
    account: AccountDiscoveryRepairObservation | null;
    cost: PublicFilterCost;
}> | null>;
export declare function readNativePublicFilterRepairStart(binding: PublicFilterSourceBinding, request: NativeRepairStartInput, context: PublicFilterConsumerContext): Promise<Readonly<{
    start: PrivacyReductionStart;
    cost: PublicFilterCost;
}> | null>;
type BookPreparationGroup = {
    members: readonly NativeBookPreparation[];
};
/** A private factory association locates the native body. Each child still resolves its registration and cut. */
export declare function advanceNativePublicFilterPreparation(binding: PublicFilterSourceBinding, input: {
    pageObservation: PublicFilterQueriedObservation;
}, context: PublicFilterConsumerContext): Promise<Awaited<ReturnType<PublicFilterSourceBinding['join']>> | null>;
export declare function advanceNativePublicFilterPreparation(binding: PublicFilterSourceBinding, input: BookPreparationGroup, context: PublicFilterConsumerContext): Promise<NativePublicFilterPreparation[] | null>;
export declare function advanceNativePublicFilterPreparation(binding: PublicFilterSourceBinding, input: {
    bootstrap: string;
    inputLimit: number;
    subjectEnrollment: SubjectEnrollment;
    coldEnrollment: ColdEnrollmentRequest;
}, context: PublicFilterConsumerContext): Promise<NativePreparationResult | null>;
export declare function advanceNativePublicFilterPreparation(binding: PublicFilterSourceBinding, input: {
    bootstrap: string;
    inputLimit?: number;
    subjectEnrollment: SubjectEnrollment;
}, context: PublicFilterConsumerContext): Promise<NativePreparationResult | null>;
export declare function advanceNativePublicFilterPreparation(binding: PublicFilterSourceBinding, input: Exclude<NativePreparationInput, {
    bootstrap: string;
}> | {
    bootstrap: string;
    inputLimit?: number;
    recovery?: PublicSourceBootstrapRecovery;
}, context: PublicFilterConsumerContext): Promise<NativePublicFilterPreparation | null>;
type BindingCost = {
    -readonly [K in keyof PublicFilterCost]: number;
} & {
    statements: number;
    rows: number;
    bytes: number;
    engineRequests: number;
};
/** Claim the ordinary prepared request identity in the membership transaction.
 * A concurrent old-format begin uses the same unique capturing index.
 */
export declare function reserveHeldSubjectBootstrap(db: CommandTransaction, member: {
    birth: string;
    bootstrap: string;
    consumer: PublicFilterConsumer;
}): Promise<void>;
export declare class PublicFilterSourceDefinitionError extends Error {
    readonly reason: PublicFilterBindingFailure['reason'];
    constructor(reason: PublicFilterBindingFailure['reason']);
}
/** Load only an existing immutable read definition. The optional byte cap lets native callers
 * debit a fixed upper bound before the retained capture and dependency keys are read.
 */
export declare function readNativePublicFilterSourceDefinition(id: string, db: CommandTransaction, routeDigest: string, search: NativeSourceBindingPorts['search'], maxBytes?: number): Promise<Readonly<{
    definition: PublicFilterSourceDefinition;
    bytes: number;
}>>;
export declare const handoffDiscoveryBookPitForPage: string;
export declare const handoffCleanDiscoveryBookPitForPage: string;
/** Native Source-owned registration; the origin association only locates the constructor configuration. */
export declare function createNativePublicFilterSourceBinding(pool: Pool, routing: Uint8Array, access: Access, ports: NativeSourceBindingPorts): PublicFilterSourceBootstrapBinding;
export {};
