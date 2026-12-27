import type { Pool, PoolClient } from 'pg';
import type { Access, AccessCheck, Actor, Resource } from '../access/index.ts';
import type { AccountDiscoveryRepairObservation } from '../access/account-discovery-source.ts';
import type {
  AccountDiscoveryEnrollment,
  enrollAccountDiscoveryHome,
  enrollNewAccountDiscoveryHomes,
} from '../access/adapters/index.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerCaptureInput,
  PublicSuggestionCaptureInput,
} from '../search/index.ts';
import type {
  PrivacyReductionStart,
  PublicFilterConsumer,
  PublicFilterCost,
  PublicFilterDependencyKey,
  PublicFilterProjectionMeaning,
  PublicFilterSource,
  PublicFilterSourceFactory,
} from './public-filter-source-contract.ts';

export type SourceBindingCaptureInput =
  | PublicFilterConsumerCaptureInput
  | PublicCanonicalCaptureInput
  | PublicSuggestionCaptureInput;

/** Shared request identity used by Semantic Source and Search consumer custody. */
export type PublicFilterConsumerContext = Readonly<{ deadline: number }>;
export type PublicFilterQueriedObservation = Readonly<{
  consumer: PublicFilterConsumer;
  snapshot:
    | Readonly<{ kind: 'pit'; observation: string; pit: string }>
    | Readonly<{ kind: 'prepared'; observation: string; build: string; generation: bigint }>;
}>;
/** An invocation-local Source check on Search's closing transaction. */
export type RetainedSourceRepairTerminal = Readonly<{
  bootstrap: string;
  step: string;
  predecessor: string;
  initialCustody?: Pick<
    Extract<SourceBindingCustodyResult, { status: 'found' }>,
    'definition' | 'queried' | 'covered' | 'execution'
  >;
  confirm(client: Pick<Pool, 'query'>): Promise<boolean>;
}>;
export type SourceBindingRepairSettlementRequest = Readonly<{
  queried: PublicFilterQueriedObservation;
  execution: string;
  commitReceiverManifest?: true;
  retainedSourceTerminal?: RetainedSourceRepairTerminal;
}>;
export type BookRankCopyCuts = Readonly<{
  original: Readonly<Record<string, unknown>>;
  current: Readonly<Record<string, unknown>>;
}>;
export type BookRankStableSeal = Readonly<{
  page: string;
  transaction: string;
  cut: BookRankCopyCuts['original'];
  retention?: Readonly<{
    /** Search-owned retention for this exact seal. Extend only the named Source FINAL. */
    statement(final: string, values: readonly unknown[]): { text: string; values: unknown[] };
    confirm(): void;
  }>;
}>;
/** Bounds one call to Search's native managed Book cut reader. */
export const DISCOVERY_BOOK_RANK_CUT_KEYS = 9;
/** The indexed three-row candidate prefix and its immutable query definition. */
export const DISCOVERY_BOOK_RANK_SCOPED_KEYS = 4;
/** Native claim keys, including one strict Book cut. */
export const DISCOVERY_BOOK_RANK_CLAIM_KEYS = 13 + DISCOVERY_BOOK_RANK_CUT_KEYS;
/** Bounded native opening history in four authority rows and one retained definition. */
export const DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS = 5;
/** The exact first-page retain, including its publication lock and reference keys. */
export const DISCOVERY_BOOK_RANK_RETENTION_KEYS = 19;
export type RankedBookPitOwner = Readonly<{ consumer: string; cut: BookRankCopyCuts['original'] }>;
/** Exact Source and Search bindings for adopting the original during PIT retention. */
export type BookPitAdoptionBinding = Readonly<{
  source_consumer: string;
  read_definition: string;
  publication: string;
  generation: string;
  release_digest: string;
  capture: string;
  dependency_keys: readonly PublicFilterDependencyKey[];
  route_digest: string;
  source_id: string;
  configuration: string;
  registered_definition: string;
}>;
export type PublicFilterConsumerUnavailable = Readonly<{
  status: 'unready' | 'unavailable';
  reason:
    | 'registration_missing'
    | 'incarnation_changed'
    | 'observation_lost'
    | 'source_pending'
    | 'routing_incomplete'
    | 'deadline'
    | 'dependency_unavailable';
  cost: PublicFilterCost;
}>;
export type SourceBindingFailure = Readonly<{
  status: 'unready' | 'unavailable';
  reason: SourceBindingFailureReason;
  cost: PublicFilterCost;
}>;

export type SourceBindingFailureReason =
  | 'source_missing'
  | 'configuration_changed'
  | 'definition_missing'
  | 'observation_lost'
  | 'execution_missing'
  | 'binding_mismatch'
  | 'owner_unavailable'
  | 'identity_pending'
  | 'deadline';

export type SourceBindingCustodyDefinition<Capture extends PublicCanonicalCaptureInput = PublicCanonicalCaptureInput> =
  Readonly<{
    source: Readonly<{ id: string; partition: number; epoch: number; configuration: string }>;
    readDefinition: string;
    meaning: PublicFilterProjectionMeaning;
    capture: Capture;
    dependencyKeys: readonly PublicFilterDependencyKey[];
  }>;

export type SourceBindingRetainedDefinition = Omit<
  SourceBindingCustodyDefinition<PublicCanonicalCaptureInput>,
  'meaning'
> &
  Readonly<{
    meaning: Omit<PublicFilterProjectionMeaning, 'release'> &
      Readonly<{
        release:
          | PublicFilterProjectionMeaning['release']
          | Readonly<{ authority: 'semantic.readRelease'; digest: string }>;
      }>;
  }>;

export type SourceBindingCustodyExecution = Readonly<{
  id: string;
  facetPopulation?: string;
  start: PrivacyReductionStart;
  ownRows: readonly Readonly<{
    original: string;
    terminal: string;
    metadataKind?: 'collection' | 'review' | 'realm' | 'template';
  }>[];
}>;

export type SourceBindingCustodyResult =
  | Readonly<{
      status: 'found';
      definition: SourceBindingRetainedDefinition;
      queried: PublicFilterQueriedObservation;
      covered: PrivacyReductionStart;
      execution: SourceBindingCustodyExecution | null;
      cost: PublicFilterCost;
    }>
  | SourceBindingFailure;

export type SourceBindingGenerationResult =
  | Readonly<{
      /** Exact Search encoding compared during a grouped registration replay. */
      registeredDefinition?: string;
      /** Placement hint for an existing settled Book withdrawal, without admission authority. */
      bookWithdrawalReadyPlacement?: boolean;
      definition: SourceBindingRetainedDefinition;
      registration: Readonly<{ partition: number; id: string }>;
      queried: PublicFilterQueriedObservation | null;
      cost: PublicFilterCost;
    }>
  | SourceBindingFailure;

/** Search bytes from an exact replay. Source must compare them to live custody when attaching a cut. */
export type SourceBindingBookRegistrationReplay = Readonly<{
  registration: Readonly<{ partition: number; id: string }>;
  registeredDefinition: string;
  bookWithdrawalReadyPlacement?: boolean;
}>;

export type SourceBindingSettlementResult =
  | Readonly<{
      status: 'settled';
      definition: SourceBindingRetainedDefinition;
      queried: PublicFilterQueriedObservation;
      execution: SourceBindingCustodyExecution;
      settlement: Readonly<{ id: string }>;
      cost: PublicFilterCost;
    }>
  | SourceBindingFailure;

export type SourceBindingRepairSettlement = Readonly<{ id: string }>;

/** Search owns filter/text planning, retained consumer custody and generation evidence. */
export type PublicFilterSearchBindingPort = Readonly<{
  deriveDependencyKeys(
    meaning: PublicFilterProjectionMeaning,
    input: SourceBindingCaptureInput,
  ): readonly PublicFilterDependencyKey[];
  readTerminalDiscoveryWindow?(
    receipt: object,
    start: object,
    target: string,
    incarnation: string,
    capture: Extract<SourceBindingCaptureInput, { representation: string }>,
  ): readonly { id: string; partition: number; securityRevision: string }[] | undefined;
  readTerminalSubjectWindow?(
    receipt: object,
    start: object,
    target: string,
    incarnation: string,
    capture: PublicFilterConsumerCaptureInput,
  ): readonly { id: string; partition: number; securityRevision: number }[] | undefined;
  readTerminalSuggestionWindow?(
    receipt: object,
    start: object,
    target: string,
    incarnation: string,
    capture: PublicSuggestionCaptureInput,
    scoped?: boolean,
  ): readonly { id: string; partition: number; securityRevision: number }[] | undefined;
  catalogue(consumer: PublicFilterConsumer, mixed: boolean): unknown;
  encodeConsumer(consumer: PublicFilterConsumer): string;
  encodeState(value: unknown): string;
  encodedStateByteLength(value: unknown): number;
  decodeState<T>(value: string): T;
  coverageRoleClient?(
    context: PublicFilterConsumerContext,
    pool: Pool,
    isolation?: 'READ COMMITTED' | 'REPEATABLE READ',
  ): PoolClient | undefined;
  coverageStart(context: PublicFilterConsumerContext): string | null;
  coverageRoleGenericPlans?(context: PublicFilterConsumerContext, pool: Pool, client: PoolClient): boolean;
  bookRankFinalCuts?(
    context: PublicFilterConsumerContext,
    queried: PublicFilterQueriedObservation,
    execution: string,
  ): BookRankCopyCuts | undefined;
  bookRankStableSeal?(
    context: PublicFilterConsumerContext,
    pool: Pool,
    client: PoolClient,
    queried: PublicFilterQueriedObservation,
    execution: string,
  ): BookRankStableSeal | undefined;
  readConsumerCustody(
    pool: Pool,
    request: Readonly<{ queried: PublicFilterQueriedObservation; execution?: string }>,
    context: PublicFilterConsumerContext,
  ): Promise<SourceBindingCustodyResult>;
  /** The transferred, sealed Subject literal before First claims its pointer. */
  readLiteralDelivery?(
    pool: Pool,
    request: Readonly<{ queried: PublicFilterQueriedObservation; registration: string }>,
    context: PublicFilterConsumerContext,
  ): Promise<SourceBindingCustodyResult>;
  readBookRegistrations?(
    pool: Pool,
    members: readonly { consumer: PublicFilterConsumer; definition: SourceBindingCustodyDefinition }[],
    context: PublicFilterConsumerContext,
  ): Promise<readonly SourceBindingGenerationResult[]>;
  readGenerationPublicationCustody(
    pool: Pool,
    consumer: PublicFilterConsumer,
    sourceHome: number | undefined,
    context: PublicFilterConsumerContext,
    observation?: string,
    recovery?:
      | 'registration'
      | 'discovery-book-registration'
      | Readonly<{ bootstrap: PrivacyReductionStart; snapshot: 'pit' | 'prepared' }>,
  ): Promise<SourceBindingGenerationResult>;
  readRepairSettlement(
    pool: Pool,
    request: SourceBindingRepairSettlementRequest,
    context: PublicFilterConsumerContext,
  ): Promise<SourceBindingSettlementResult>;
  withRepairAllowance<T>(spent: PublicFilterCost, work: () => Promise<T>, maintenance?: boolean): Promise<T>;
}>;

/** Access supplies current Account repair inputs, authorization and deadline classification. */
export type PublicFilterAccessBindingPort = Readonly<{
  readAccountRepairs(
    pool: Pool,
    ids: readonly string[],
    context: PublicFilterConsumerContext,
  ): Promise<ReadonlyMap<string, AccountDiscoveryRepairObservation>>;
  readAccountRepair(
    pool: Pool,
    id: string,
    context: PublicFilterConsumerContext,
  ): Promise<AccountDiscoveryRepairObservation>;
  enrollAccountHome(
    pool: Pool,
    input: Parameters<typeof enrollAccountDiscoveryHome>[1],
    context: PublicFilterConsumerContext,
  ): Promise<AccountDiscoveryEnrollment>;
  readonly newAccountEnrollment?: Readonly<{
    groupSize: number;
    probeInputsPerHome: number;
    enroll: typeof enrollNewAccountDiscoveryHomes;
  }>;
  classifyUnavailability(error: unknown): string | undefined;
  requireDeadline(deadline: number): void;
  isUnavailable(error: unknown): boolean;
  checkSubjectRead(
    access: Access,
    actor: Actor,
    action: string,
    resource: Resource,
    context: Readonly<{ pool: Pool; deadline: number }>,
  ): Promise<AccessCheck>;
}>;

export type SourceBindingConfiguration = Parameters<PublicFilterSourceFactory>[0];
export type SourceBindingFactory = (
  pool: Pool,
  routing: Uint8Array,
  access: Access,
) => import('./public-filter-source-binding.ts').PublicFilterSourceBootstrapBinding;

/** Capabilities consumed by the native Semantic binding producer. */
export type NativeSourceBindingPorts = Readonly<{
  search: PublicFilterSearchBindingPort;
  access: PublicFilterAccessBindingPort;
  sourceOrigin(source: PublicFilterSource): SourceBindingConfiguration | undefined;
  sourceFactory(config: SourceBindingConfiguration): PublicFilterSource;
}>;

/** The constructed Semantic application installs the real native, Search and Access producers together. */
export type SourceBindingNativeOwner = Readonly<{
  createBinding(
    pool: Pool,
    routing: Uint8Array,
    access: Access,
    ports: NativeSourceBindingPorts,
  ): import('./public-filter-source-binding.ts').PublicFilterSourceBootstrapBinding;
  createSource(
    config: SourceBindingConfiguration,
    bindingFactory: SourceBindingFactory,
    search: PublicFilterSearchBindingPort,
    access: PublicFilterAccessBindingPort,
  ): PublicFilterSource;
  readDefinition(
    id: string,
    pool: Pool,
    routeDigest: string,
    search: PublicFilterSearchBindingPort,
    maxBytes?: number,
  ): Promise<
    Readonly<{
      definition: import('./public-filter-source-binding.ts').PublicFilterSourceDefinition;
      bytes: number;
    }>
  >;
}>;

export type SourceBindingApplicationPorts = Readonly<{
  native: SourceBindingNativeOwner;
  search: PublicFilterSearchBindingPort;
  access: PublicFilterAccessBindingPort;
}>;

export type SourceBindingApplication = Readonly<{
  createBinding(
    pool: Pool,
    routing: Uint8Array,
    access: Access,
  ): import('./public-filter-source-binding.ts').PublicFilterSourceBootstrapBinding;
  createSource(config: SourceBindingConfiguration): PublicFilterSource;
  sourceOrigin(source: PublicFilterSource): SourceBindingConfiguration | undefined;
  readDefinition(
    id: string,
    pool: Pool,
    routeDigest: string,
    maxBytes?: number,
  ): ReturnType<SourceBindingNativeOwner['readDefinition']>;
}>;
