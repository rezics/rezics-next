/** Library-owned ports. Foreign Access, Search, Semantic and Content implement these; Library never imports them. */
import type { LibraryActor, LibraryAccountActor } from './actors.ts';
import type { CanonicalCollectionCandidate, CanonicalSourceReceivingCost, CollectionSource, CollectionSourceObservation, NativeCollectionOrdinalPageBound, NativeSourceIdentity, PreparedCollectionSource } from './source.ts';
import type { MembersWorkDefinition, PreparationLocator } from './preparation-work.ts';
import type { NestedAdmissionAccount } from './membership.ts';
import type { WorkAllowance, WorkDimensions, WorkReceipt } from './work-dimensions.ts';
import type { ProgressOperationCatalog } from './progress-operations.ts';
import type { CollectionAuthorizationPreparation, CollectionListFilter, SpecializeCollectionListInput } from './collection-policy.ts';
import type { LibrarySemanticObservationCapability } from './semantic-observation.ts';
export type IdentityWorkHandle = Readonly<{
    resultByteBound(key: string): number | undefined;
}>;
export type QueryText = Readonly<{
    sql: string;
    params?: readonly string[];
}>;
type CommandQueryText = QueryText & Readonly<{
    wireSql: string;
}>;
export type AuthorizationDecision = Readonly<{
    authorized: boolean;
    reason?: 'unbound' | 'denied';
}>;
/** Same shape as Content/Semantic cover wire so Collection HTTP, pins, Search recents and Zone pages share one type. */
export type LibraryCoverCredit = {
    rightsHolder: string;
    via: {
        name: string;
        url: string;
    };
    license: string;
    obligations: ('cc:Attribution' | 'cc:ShareAlike' | 'cc:Notice' | 'cc:SourceCode')[];
};
export type LibraryCoverSummary = {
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
    credit: LibraryCoverCredit;
};
export type LibraryRelease = Readonly<{
    digest: string;
    release: unknown;
}>;
/** Live account/group/action admission. Access implements this at composition. */
export interface AuthorizationCapability {
    admitCollectionRead(input: {
        actor: LibraryActor;
        at: unknown;
        deadline: number;
        route: number;
        collectionId: string;
        curatorAccountId: string | null;
        visibility: 'private' | 'unlisted' | 'public';
        membershipKind: 'curated' | 'dynamic';
        privateOwner: boolean;
    }): Promise<AuthorizationDecision>;
    fenceAccount(tx: unknown, accountId: string): Promise<void>;
    isLifecycleDenied(error: unknown): boolean;
    commandAuthorization(...args: readonly unknown[]): Promise<unknown>;
    deadlineClient<T extends object>(client: T, deadline: number): T;
    within<T>(deadline: number, work: () => Promise<T>): Promise<T>;
    specializeCollectionList(input: SpecializeCollectionListInput): CollectionListFilter;
    collectionAuthorizationPreparation(): CollectionAuthorizationPreparation;
}
/** Original and terminal identity/disclosure. Semantic implements this at composition. */
export interface IdentityDisclosureCapability {
    readRelease(source: unknown, digest: string, options?: Readonly<{
        composed?: boolean;
    }>): Promise<unknown>;
    readBaseReleases?(source: unknown, digests: readonly string[], maxColdBodies: number): Promise<ReadonlyMap<string, unknown>>;
    readOriginalTerminal(input: {
        actor: LibraryActor;
        subjectId: string;
        deadline: number;
        at: unknown;
    }): Promise<Readonly<{
        original: string | null;
        terminal: string | null;
    }>>;
    readActiveRelease(source: unknown): Promise<LibraryRelease | null>;
    initiatorCommitment(original: unknown): string;
}
export type PreparedSearchScope = Readonly<{
    prepared: Readonly<{
        basis: unknown;
    }>;
    work: WorkReceipt;
    scope: {
        sourcePrefix(prepared: unknown, input: Readonly<{
            afterSubjectId: string | null;
            allowance: WorkAllowance;
            candidateLimit?: number;
        }>): Promise<Readonly<{
            candidates: readonly CanonicalCollectionCandidate[];
            observation: CollectionSourceObservation;
            exhausted: boolean;
            coveredThrough: string | null;
            work: WorkReceipt;
        }>>;
        evaluate(prepared: unknown, subjects: readonly string[], input: unknown): Promise<Readonly<{
            values: readonly unknown[];
        }>>;
        work(result: unknown): WorkReceipt;
    };
}>;
export type SearchFilterLeafKind = 'catalogue' | 'owner';
/** Search scope preparation. Search implements this at composition through the existing service object. */
export interface SearchPreparationCapability {
    prepareScope(input: {
        search: unknown;
        access: unknown;
        actor: LibraryActor;
        routeKey: Uint8Array;
        nativeT: unknown;
        deadline: number;
        filter: unknown;
        releaseDigest: string;
        /** A native owner identity or the exact captured Library Source to resolve at composition. */
        identity: NativeSourceIdentity | PreparedCollectionSource;
        allowance: WorkAllowance;
    }): Promise<PreparedSearchScope>;
    ownerFilterHasOwnerLeaf(filter: unknown): boolean;
    filterLeaves(filter: unknown): readonly SearchFilterLeafKind[];
}
/** Content publication side effects remain Content-owned; Library admits the Source hold. */
export interface ContentPublicationCapability {
    admitActivatedOutput(input: {
        observation: CollectionSourceObservation;
        privateWorking: boolean;
    }): Readonly<{
        admitted: boolean;
        reason: 'private_working' | 'activated_public' | 'unavailable';
    }>;
    readableCover(input: {
        actor: LibraryActor;
        mediaId: string;
        deadline: number;
        routeKey?: Uint8Array;
        clock?: () => Date;
    }): Promise<LibraryCoverSummary | null>;
}
export type IdentitySqlWork = Readonly<{
    sql: string;
    nativeRows: number;
    nativePoints: number;
    identityMetadataRows: number;
    emptySeeks: number;
    resultBytes: number;
    candidateKeys?: number;
    rangeLimitParameter?: number;
}>;
export type IdentityNativeCatalog = Readonly<{
    libraryIdentitySQL: Readonly<Record<string, string>>;
    sqlWork: Readonly<Record<string, IdentitySqlWork>>;
    selected: Readonly<Record<string, Readonly<{
        sql: string;
        values: readonly unknown[];
        rows: number;
        points: number;
        metadata: number;
        output: number;
        seeks?: number;
        candidates?: number;
    }>>>;
    basisQueries: readonly QueryText[];
    basisWork: readonly Readonly<{
        sql: string;
        nativeRows: number;
        nativePoints: number;
        identityMetadataRows: number;
        emptySeeks: number;
        resultBytes: number;
    }>[];
    plan: QueryText;
    job: QueryText;
    time: CommandQueryText;
    fence: CommandQueryText;
    noEffectFence: CommandQueryText;
    partition: QueryText;
    account: QueryText;
    commit: QueryText;
    savedJob: QueryText;
    libraryTransform: QueryText;
    identityEpochLibraryInputsSQL: string;
    inputs: QueryText;
    originals: QueryText;
    owners: QueryText;
    sources: QueryText;
    pending: QueryText;
    mapping: QueryText;
    facts: QueryText;
    labels: QueryText;
    libraryIdentityJobSizeSQL: string;
    libraryIdentityBoundedPlanSQL: string;
    planResultBytes: number;
    selectedBindCeiling: (sql: string, values: readonly unknown[]) => boolean;
}>;
export interface IdentityNativeCapability {
    bound(sql: string, values: readonly unknown[], work?: IdentityWorkHandle): unknown;
    footprint(sql: string, values: readonly unknown[], work?: IdentityWorkHandle): WorkDimensions | undefined;
    selectedFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined;
    isFullPartitionSQL(sql: string): boolean;
    isSourceBasisSQL(sql: string): boolean;
    sourceBasisFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined;
    sourceBasisBound(sql: string, values: readonly unknown[]): unknown;
    selectedBound(sql: string, values: readonly unknown[]): unknown;
    basisStatements(): readonly Readonly<{
        sql: string;
        values: readonly unknown[];
        work: WorkDimensions;
        engineRequests: 0;
    }>[];
    jobSizeSQL: string;
}
export interface SourceCaptureCapability {
    prepare(input: {
        actor: LibraryActor;
        collectionId: string;
        deadline: number;
        at: unknown;
        allowance: WorkAllowance;
        /** The exact Source instance whose prepared handle the caller will use for continuation. */
        source?: Pick<CollectionSource, 'prepare'>;
        logical?: boolean;
        ordinaryPage?: boolean;
    }): Promise<{
        source: PreparedCollectionSource;
        work: WorkReceipt;
    }>;
}
/** Constructed Collection Source limits. Composition supplies the native values; applications do not load them. */
export type CollectionSourceLimits = Readonly<{
    collectionWorkGroupLimit: number;
    ordinalPageBound: (limit: number) => NativeCollectionOrdinalPageBound;
    receivingCost: CanonicalSourceReceivingCost;
}>;
/** Open a Collection Source for one pool/access/clock. Search holds the returned operations. */
export interface CollectionSourceFactory {
    open(input: Readonly<{
        pool: unknown;
        access: unknown;
        clock?: () => Date;
    }>): CollectionSource;
}
/** Same-client Source state and group continuation used by scoped Members work. */
export interface CollectionSourceWorkCapability {
    readState(input: Readonly<{
        pool: unknown;
        work: unknown;
        access: unknown;
        deadline: number;
    }>): Promise<unknown>;
    readGroup(input: Readonly<{
        work: unknown;
        state: unknown;
        subjectId: string;
        after: unknown;
        limit: number;
        deadline: number;
    }>): Promise<unknown>;
}
/** Native Members episode getter. Search validates the returned identity and observation. */
export interface MembersWorkDefinitionCapability {
    readWorkDefinition(input: {
        work: Readonly<{
            tx: unknown;
            locator: PreparationLocator;
        }>;
        pool: unknown;
        access: unknown;
        deadline: number;
    }): Promise<MembersWorkDefinition | null>;
}
export type NativeCollectionWorkHandle = Readonly<{
    receipt(): WorkReceipt;
    available(axis: keyof WorkDimensions): number;
}>;
export interface NativeCollectionWorkFactory {
    createWork(allowance: WorkAllowance, deadline: number): NativeCollectionWorkHandle;
}
/** Composition connects storage to original native command/admission/source effects, never the reverse. */
export interface CollectionPublicationNativeCapability {
    createCommands(config: unknown): unknown;
    readBuiltinRule(client: unknown, route: number, collectionId: string): Promise<unknown>;
    admitStep(tx: unknown, locator: Readonly<{
        route: number;
        ownerAccountId: string;
        collectionId: string;
        publicationId: string;
    }>): Promise<boolean>;
}
/** Native rule admission uses the caller's original pool, actor and command time. */
export interface CollectionRuleAuthorityCapability {
    readAccount(client: unknown, route: number, accountId: string): Promise<Readonly<{
        kind: string;
        state: string;
        fenced: boolean;
        minimumAuthnEpoch: bigint;
    }> | null>;
    admitGroup(input: Readonly<{
        pool: unknown;
        access: unknown;
        actor: LibraryAccountActor;
        action: string;
        deadline: number;
        at: unknown;
    }>): Promise<void>;
    compileOwnerFilter(filter: unknown): void;
    denied(): Error;
}
export type LibraryCapabilities = Readonly<{
    semanticObservations: LibrarySemanticObservationCapability;
    collectionRetentionNative?: import('./collection-mutation.ts').CollectionRetentionNativeCapability;
    collectionPublicationNative?: CollectionPublicationNativeCapability;
    collectionRuleAuthority?: CollectionRuleAuthorityCapability;
    collectionMutations?: import('./collection-mutation.ts').CollectionMutationApplication;
    authorization: AuthorizationCapability;
    identityDisclosure: IdentityDisclosureCapability;
    searchPreparation: SearchPreparationCapability;
    contentPublication: ContentPublicationCapability;
    identityNative: IdentityNativeCapability;
    sourceCapture: SourceCaptureCapability;
    progressCatalog: ProgressOperationCatalog;
    accountAdmission: NestedAdmissionAccount;
}>;
export {};
