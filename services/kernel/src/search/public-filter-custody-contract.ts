import type { KindCataloguePin } from '@rezics/definitions';
import type { PoolClient } from 'pg';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerCaptureInput,
  PublicFilterConsumerContext,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import type {
  BookPitAdoptionBinding,
  NativeSourceRepairLocator,
  PrivacyReductionStart,
  PublicFilterConsumer,
  PublicFilterCost,
  PublicFilterDependencyKey,
  PublicFilterProjectionMeaning,
  PublicFilterSourceBinding,
  PublicSourceRepair,
  SourceBindingBookRegistrationReplay,
} from '../semantic/index.ts';
import type { OpenSearch } from './opensearch.ts';
import type { RankedBookPitOwner } from '../semantic/contract/book-rank.ts';
import type { StockBookRankRetention } from './stock-book-rank-window.ts';
import type { AccountDiscoveryRepairObservation } from '../access/account-discovery-source.ts';
import type {
  PublicFilterPreparationSegmentEntry,
  PublicFilterPreparationSegmentFrontier,
} from './public-filter-preparation-segment.ts';

/** Structural Source data copied by trusted producers; custody never certifies Source authority. */
export type CustodyDefinition<Capture extends PublicCanonicalCaptureInput = PublicFilterConsumerCaptureInput> =
  Readonly<{
    source: Readonly<{ id: string; partition: number; epoch: number; configuration: string }>;
    readDefinition: string;
    meaning: PublicFilterProjectionMeaning;
    capture: Capture;
    dependencyKeys: readonly PublicFilterDependencyKey[];
  }>;
/** Exact immutable authority consumed through semantic.readRelease, including registered composites.
 * This locates complete meaning, never current Source permission or a reduced copy of its grammar.
 */
export type CustodyReleaseReference = Readonly<{
  authority: 'semantic.readRelease';
  digest: string;
}>;
/** Wide meanings retain their immutable authority instead of copying a four-MiB release into one MiB. */
export type CustodyRetainedDefinition = Omit<CustodyDefinition<PublicCanonicalCaptureInput>, 'meaning'> &
  Readonly<{
    meaning: Omit<PublicFilterProjectionMeaning, 'release'> &
      Readonly<{
        release: PublicFilterProjectionMeaning['release'] | CustodyReleaseReference;
      }>;
  }>;
export type CustodyRegistration = Readonly<{ partition: number; id: string }>;
export type CustodyExecution = Readonly<{
  id: string;
  facetPopulation?: string;
  start: PrivacyReductionStart;
  ownRows: readonly Readonly<{
    original: string;
    terminal: string;
    metadataKind?: 'collection' | 'review' | 'realm' | 'template';
  }>[];
}>;
export type AssetCloseStage =
  | 'before'
  | 'barrier'
  | 'meter'
  | 'inventory'
  | 'transfer'
  | 'delete'
  | 'settlement'
  | 'closed'
  | 'source';
export type AssetClose = Readonly<{ released(cost: CustodyCost): void; stage?: (stage: AssetCloseStage) => void }>;
/** Durable bounded lease: the producer must release in finally, including failed native work. */
export type CustodyUse = Readonly<{ observation: string; token: string }>;
export type CustodyRankedPitGrant =
  | Readonly<{ status: 'granted'; owner: RankedBookPitOwner; allowRankHistory?: true; fund(): void }>
  | Readonly<{ status: 'rank_pending' }>;
export type CustodyCost = PublicFilterCost &
  Readonly<{ statements: number; rows: number; bytes: number; engineRequests: number }>;
export type CustodyFailure = Readonly<{
  status: 'unready' | 'unavailable';
  reason:
    | 'source_missing'
    | 'configuration_changed'
    | 'definition_missing'
    | 'observation_lost'
    | 'execution_missing'
    | 'binding_mismatch'
    | 'owner_unavailable'
    | 'identity_pending'
    | 'deadline';
  cost: CustodyCost;
}>;
export type CustodyFound = Readonly<{
  status: 'found';
  definition: CustodyRetainedDefinition;
  queried: PublicFilterQueriedObservation;
  covered: PrivacyReductionStart;
  execution: CustodyExecution | null;
  cost: CustodyCost;
}>;
export type CustodyRetained = Readonly<{
  status: 'retained';
  claimWork?: string;
  /** Request reference retained with a required Book rank cut. */
  rankedPageUse?: CustodyUse;
  bookRankCut?: 'strict' | 'scoped';
  queried: PublicFilterQueriedObservation;
  cost: CustodyCost;
}>;
export type CustodyRead = Readonly<{ queried: PublicFilterQueriedObservation; execution?: string }>;
export type CustodyPreparationFrontier = PublicFilterPreparationSegmentFrontier & Readonly<{ literal?: true }>;
export type CustodyPreparationWindow = Readonly<{
  status: 'ready';
  literalRank?: true;
  hits: readonly unknown[];
  rawCount: number;
  outputCount: number;
  cost: CustodyCost;
}>;
export type CustodyPreparationUnavailable = Readonly<{
  status: 'preparing' | 'missing';
  cost: CustodyCost;
}>;
/** Only the native reader may return this opaque locator. It is never caller evidence. */
declare const privateProducerBrand: unique symbol;
export type NativePublicFilterRepairSettlement = Readonly<{ id: string; [privateProducerBrand]: true }>;
export type PublicFilterRepairSettlementResult =
  | (CustodyFailure & Readonly<{ advanced?: true }>)
  | Readonly<{
      status: 'settled';
      definition: CustodyRetainedDefinition;
      queried: PublicFilterQueriedObservation;
      execution: CustodyExecution;
      settlement: NativePublicFilterRepairSettlement;
      cost: CustodyCost;
    }>;
/** The original Source module owns repair verification and its durable locators. */
export type {
  NativeSourceRepairLocator,
  NativeSourceRepairRead,
  NativeSourceRepairVerification,
  NativeSourceRepairStepRead,
  NativeSourceRepairStepVerification,
} from '../semantic/index.ts';
export type PublicFilterRepairSourceBinding = PublicFilterSourceBinding;
export type RetainedSourceRepair = Omit<PublicSourceRepair, 'receipt'> &
  Readonly<{ receipt: NativeSourceRepairLocator }>;
/** Internal native storage shapes. Only data fields of the Source locator are persisted. */
export type RetainedRepairPage = Readonly<{
  /** Actual owner-native step locator, including the final step whose public frontier is null. */
  sourceStep: string;
  predecessor: string | null;
  frontier: string | null;
  complete: boolean;
  repairs: readonly RetainedSourceRepair[];
  /** Hash of the one existing physical winner and all verified original locators. */
  comparedBook?: string;
  /** The independently verified creation-range writer obligation. */
  subject?: Pick<PublicSourceRepair['source'], 'subject' | 'partition' | 'epoch' | 'position'>;
  /** Independent native Account input, never a Subject projection or privacy cause. */
  account?: AccountDiscoveryRepairObservation;
}>;
export type RetainedRepairSettlement = Readonly<{
  id: string;
  bootstrap: string;
  covered: PrivacyReductionStart;
  /** Same immutable parent execution; start and ownRows remain solely in its existing record. */
  execution: string;
  pages: number;
  frontier: string | null;
  closed: boolean;
  fence: Readonly<{
    transaction: string;
    incarnation: string;
    allocation?: string;
    engineCheckpoint?: string;
    evidenceRevision?: string;
    writeAlias: string;
    sourceEpoch: number;
    refresh: unknown;
  }> | null;
}>;
export interface PublicFilterCustody {
  register(
    request: Readonly<{
      definition: CustodyDefinition<PublicCanonicalCaptureInput>;
      physicalTarget: string;
      consumerGeneration: string;
      projectionGeneration: string;
      catalogue?: KindCataloguePin | null;
      /** UUID from the same request's canonical Book admission. Only exact read-only registration replay may reuse it. */
      bookReplayIncarnation?: string;
      /** Selected Book view and its mounted kinds, qualified together with the exact registration. */
      bookScope?: Readonly<{
        prefix: string;
        generation: number;
        uuid: string;
        incarnation: string;
        kinds: readonly string[];
      }>;
    }>,
    search: OpenSearch,
    context: PublicFilterConsumerContext,
    /** The Book request's bounded transport owns its canonical index read. */
    bookSearch?: OpenSearch,
  ): Promise<
    | Readonly<{
        status: 'registered';
        consumerWork?: string | null;
        consumerBootstrap?: string | null;
        bookRegistrationReplay?: SourceBindingBookRegistrationReplay;
        registration: CustodyRegistration;
        consumer: PublicFilterConsumer;
        cost: CustodyCost;
      }>
    | (CustodyFailure & { bookScopeFailure?: 'incarnation_changed' | 'dependency_unavailable' })
  >;
  openPit(
    request: Readonly<{
      registration: CustodyRegistration;
      covered: PrivacyReductionStart;
      keepAliveMs: number;
      claim?: string;
      /** Required cuts must bracket the entire physical open before the PIT can be retained. */
      retainBookRankCopyCut?: true | 'required';
      /** The original opener also owns the first ranked page. */
      retainRankedPageUse?: true;
    }>,
    search: OpenSearch,
    context: PublicFilterConsumerContext,
    /** An original grant returns the budget check to perform immediately before its sole physical dispatch. */
    admitPhysicalOpen?: () => Promise<(() => void) | undefined>,
    /** Move this exact opener's recovery work with its retained physical receipt. */
    claimWork?: Readonly<{
      previous: string;
      bookRequestCapture?: string;
      /** Only a fresh ordinary mixed page can request an exact physical comparison. */
      discoveryReader?: true;
      retained(queried: PublicFilterQueriedObservation, fixedDiscoveryPit?: true): string;
      rankedOpen?(): Promise<CustodyRankedPitGrant | undefined>;
      observeRank?: import('./public-filter-coverage-page.ts').ObserveBookRank;
      /** Adopt the named original and reserve its first window before acknowledging retention. */
      firstWindow?: Readonly<{
        adoption: BookPitAdoptionBinding;
        adopted(queried: PublicFilterQueriedObservation): string | Promise<string>;
        reserve(
          client: PoolClient,
          queried: PublicFilterQueriedObservation,
          use: CustodyUse,
          adoptedWork: string,
          costThroughCommit: CustodyCost,
        ): Promise<void>;
      }>;
    }>,
  ): Promise<CustodyRetained | CustodyFailure>;
  /** Immutable SQL prepared input owned by this observation, not a mutable cache or population proof. */
  retainPrepared(
    request: Readonly<{
      registration: CustodyRegistration;
      covered: PrivacyReductionStart;
      build: string;
      generation: bigint;
      rows: CustodyExecution['ownRows'];
      expiresAt: number;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<CustodyRetained | CustodyFailure>;
  /** Preserve the Source observation and its property, with no readable hit segment. */
  retainFacetPopulation(
    request: Readonly<{
      registration: CustodyRegistration;
      covered: PrivacyReductionStart;
      build: string;
      property: string;
      expiresAt: number;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<CustodyRetained | CustodyFailure>;
  /** Read the small source cursor/count frontier for one exact immutable build. */
  readPreparationFrontier(
    request: Readonly<{
      registration: CustodyRegistration;
      build: string;
      generation: bigint;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ status: 'found'; frontier: CustodyPreparationFrontier; cost: CustodyCost }> | CustodyFailure>;
  /** Lease the original PIT and read one physical score frontier on the current work binding. */
  openLiteralStep?(
    request: Readonly<{
      registration: CustodyRegistration;
      build: string;
      generation: bigint;
      queried: PublicFilterQueriedObservation;
      work: string;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    | Readonly<{
        status: 'acquired';
        use: CustodyUse;
        frontier: CustodyPreparationFrontier;
        /** The original prepared observation, only after a concurrent EOF. */
        queried?: PublicFilterQueriedObservation;
        cost: CustodyCost;
      }>
    | CustodyFailure
  >;
  /** Atomically append one bounded step and advance its indexed raw/output frontier. */
  appendPreparationSegment(
    request: Readonly<{
      populationJob?: string;
      /** Verified reader binding and receipt. A successful literal append consumes the PIT use. */
      literal?: Readonly<{
        queried: PublicFilterQueriedObservation;
        use: CustodyUse;
        work: string;
        plan: string;
        receipt: string;
        examined: number;
      }>;
      registration: CustodyRegistration;
      consumer: PublicFilterConsumer;
      build: string;
      generation: bigint;
      expected: Readonly<{
        rawCount: number;
        outputCount: number;
        after: readonly (string | number | null)[] | undefined;
      }>;
      entries: readonly PublicFilterPreparationSegmentEntry[];
      after: readonly (string | number | null)[] | undefined;
      rawExhausted: boolean;
      /** Retain the immutable observation in the same transaction as its terminal segment. */
      retain?: Readonly<{ covered: PrivacyReductionStart; expiresAt: number }>;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    | Readonly<{ status: 'appended' | 'replayed'; queried?: PublicFilterQueriedObservation; cost: CustodyCost }>
    | CustodyFailure
  >;
  /** Create or recover the prepared observation after raw Search exhaustion; still unreadable until finalization. */
  retainPreparedSegments(
    request: Readonly<{
      populationJob?: string;
      registration: CustodyRegistration;
      covered: PrivacyReductionStart;
      build: string;
      generation: bigint;
      rawCount: number;
      outputCount: number;
      expiresAt: number;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<CustodyRetained | CustodyFailure>;
  /** Mark a raw-exhausted build servable after the consumer's source disclosure has completed. */
  completePreparationBuild(
    request: Readonly<{
      populationJob?: string;
      queried: PublicFilterQueriedObservation;
      rawCount: number;
      outputCount: number;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ status: 'complete' | 'verifying'; cost: CustodyCost }> | CustodyFailure>;
  /** One indexed window. It never includes the stored owner witness. */
  readPreparedWindow(
    request: Readonly<{
      queried: PublicFilterQueriedObservation;
      use: CustodyUse;
      afterOutputOrdinal: number;
      /** Scored order only. Null starts the ranking, otherwise seek after the last consumed [score,id]. */
      literalAfter?: readonly (string | number | null)[] | null;
      size: number;
      /** Optional membership lookup within this same complete, bounded preparation. */
      titleWorks?: readonly string[];
      /** Point probes into the sealed score order, independent of its delivery frontier. */
      literalTitles?: true;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<CustodyPreparationWindow | CustodyPreparationUnavailable | CustodyFailure>;
  acquire(
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    readConsumerWork?: boolean,
    previousExecution?: string,
    /** A named Book resume can enroll its exact reference inside the native START role. */
    continuation?: Readonly<{ client: PoolClient; use: CustodyUse }>,
  ): Promise<
    | Readonly<{
        status: 'acquired';
        use: CustodyUse;
        consumerWork?: string | null;
        /** Exact parent window from this enrolled PIT. Null means it was absent. */
        previousWindow?: string | null;
        bookRankCut?: 'strict' | 'scoped';
        cost: CustodyCost;
      }>
    | CustodyFailure
  >;
  appendExecution(
    request: Readonly<{ use: CustodyUse; execution: CustodyExecution }>,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ status: 'appended'; cost: CustodyCost }> | CustodyFailure>;
  release(
    use: CustodyUse,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ status: 'released'; cost: CustodyCost }> | CustodyFailure>;
  /** Release the request reference inside FINAL. */
  releaseBookReference(
    use: CustodyUse,
    client: PoolClient,
    context: PublicFilterConsumerContext,
    stockRank?: StockBookRankRetention,
  ): Promise<Readonly<{ status: 'released'; cost: CustodyCost }> | CustodyFailure>;
  notifyBookReferenceReleased(
    use: CustodyUse,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ status: 'released'; cost: CustodyCost }> | CustodyFailure>;
  /** Retain the actual query response locator under the existing active use, including malformed results. */
  retainPit(
    request: Readonly<{ use: CustodyUse; queried: PublicFilterQueriedObservation; pit: string }>,
    context: PublicFilterConsumerContext,
  ): Promise<CustodyRetained | CustodyFailure>;
  renewPit(
    queried: PublicFilterQueriedObservation,
    keepAliveMs: number,
    search: OpenSearch,
    context: PublicFilterConsumerContext,
  ): Promise<CustodyRetained | CustodyFailure>;
  /** Write the exact close barrier and release this page's reference on its FINAL client. */
  fenceExhaustedBook(
    queried: PublicFilterQueriedObservation,
    release: CustodyUse,
    client: PoolClient,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ status: 'fenced'; cost: CustodyCost }> | CustodyFailure>;
  closeObservation(
    queried: PublicFilterQueriedObservation,
    search: OpenSearch,
    context: PublicFilterConsumerContext,
    release?: CustodyUse,
    retireBookSource?: true,
    committedFence?: true,
    assetClose?: AssetClose,
  ): Promise<
    | Readonly<{ status: 'closed'; consumerWork: string | null; sourceRetired?: true; cost: CustodyCost }>
    | CustodyFailure
  >;
  retire(
    registration: CustodyRegistration,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ status: 'retired'; cost: CustodyCost }> | CustodyFailure>;
  read(request: CustodyRead, context: PublicFilterConsumerContext): Promise<CustodyFound | CustodyFailure>;
  /** Drains local method calls; committed observations survive factory recovery. Supplied resources stay open. */
  close(): Promise<void>;
}
