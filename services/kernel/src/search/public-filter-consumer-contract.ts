import type { Pool } from 'pg';
import type { PublicFilterSourceBinding, PublicFilterSourceDefinition } from '../semantic/index.ts';
import type {
  PublicFilterConsumerContext,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
} from '../semantic/index.ts';
import type {
  DiscoveryConsumerCaptureInput,
  DiscoveryConsumerQuery,
  DiscoveryOwnerRegistry,
  DiscoveryRegistry,
} from './discovery.ts';
import type { FilterDocument } from '@rezics/filter';
import type { TextNode } from './text.ts';
import type { KernelClock } from '../clock.ts';
import type {
  PublicFilterConsumer,
  PublicFilterCost,
  PublicFilterProjectionMeaning,
  PublicFilterSource,
  PrivacyReductionHead,
  PrivacyReductionStart,
} from '../semantic/index.ts';
import type { OpenSearch } from './opensearch.ts';
import type { SearchPlan, SearchResult, SubjectHit } from './query.ts';
import type { CreditSearchSource } from './credit-search.ts';
import type { SubjectLiteralStep } from './subject-literal-step.ts';

/** Native mixed preparation advances one bounded page before saving its durable frontier. */
export const PUBLIC_FILTER_PREPARATION_BATCH_SIZE = 100;
/** Raw mixed candidates include duplicates and current-predicate rejects. */
export const PUBLIC_FILTER_PREPARATION_RAW_LIMIT = 1_000;

export type { PublicFilterConsumerContext, PublicFilterConsumerUnavailable, PublicFilterQueriedObservation };

/** Shared semantic input, never a compiled-only admission. All inherited native DSL/metadata
 * fields are optional compatibility evidence and must match the plan derived from this AST.
 * Undefined explicitly means no filter/text; order, size and keyset retain Search semantics.
 */
export type PublicFilterConsumerCaptureInput = Readonly<
  SearchPlan & {
    filterDocument: FilterDocument | undefined;
    text: TextNode | undefined;
    /** Requested public slots, independent of derived native batch size. Legacy callers default to size. */
    pageSize?: number;
    /** Full native catalogue publication includes the fixed text/order coverage scope. */
    catalogueCoverage?: true;
    /** Enroll the physical name_sort field on new catalogue publications. */
    catalogueNameSort?: true;
    /** Sorted additional public filter dependencies covered by this catalogue generation. */
    catalogueProperties?: readonly string[];
    /** Exact public Book type/name page, without advanced Search projections. */
    bookTypeList?: true;
    /** The physical Subject generation indexes the exact Book character bands. */
    bookCharacterIndex?: true;
    /** Private statement-value observation. The Semantic owner supplies all contributors. */
    facetPopulation?: string;
    /** The unscoped Type facet owns this prepared Subject capture, including its hit window. */
    typeFacet?: true;
  }
>;

/** Prefix is its own canonical semantic input, never a TextNode or caller DSL. */
export type PublicSuggestionCaptureInput = Readonly<{
  purpose: 'suggest';
  prefix: string;
  /** Exact header Type scope admitted by the release. An empty intersection matches nothing. */
  catalogueTypes?: readonly string[];
  /** Only retained prefixes with a residual predicate are eligible for a finished parent. */
  pageSize?: number;
  size: number;
  generation?: number;
  filterDocument: undefined;
  text: undefined;
}>;

/** Retained by the same custody registry and resolved by the same native Source definition. */
export type PublicCanonicalCaptureInput =
  | PublicFilterConsumerCaptureInput
  | DiscoveryConsumerCaptureInput
  | (PublicSuggestionCaptureInput & Readonly<{ after?: never }>);

export type PublicSuggestionQuery =
  | (Omit<Extract<PublicFilterConsumerQuery, { status: 'queried' }>, 'result' | 'window'> &
      Readonly<{ result: readonly SubjectHit[] }>)
  | Exclude<PublicFilterConsumerQuery, { status: 'queried' }>;

/** Locator of persisted native repair work, not an input/frontier or completion assertion. */
export type PublicFilterConsumerJob = Readonly<{ consumer: PublicFilterConsumer; job: string }>;

export type PublicFilterConsumerCapture =
  | Readonly<{ status: 'preparing'; repair: PublicFilterConsumerJob; cost: PublicFilterCost }>
  | Readonly<{
      status: 'captured';
      queried: PublicFilterQueriedObservation;
      /** Original consumer whose Source scope was verified for this keyset rollover. */
      predecessor?: PublicFilterConsumer;
      repair: PublicFilterConsumerJob;
      cost: PublicFilterCost;
    }>
  | (PublicFilterConsumerUnavailable & Readonly<{ sourceReason?: string }>);

/** Consume a raw prefix of a retained execution; only the producer resolves native keys. */
export type PublicFilterConsumerRefill = Readonly<{
  execution: string;
  consumed: number;
  size: number;
  /** Signed spend from a finished page. Native custody verifies its kind, tail and consumption. */
  finishedParent?: Readonly<{ kind: 'literal' | 'catalogue' | 'suggestion'; candidates: number; rounds: number }>;
}>;

/** Ordinals in THIS execution, including rejected/duplicate/lookahead raw candidates. */
export type PublicFilterConsumerWindow = Readonly<{
  positions: readonly number[];
  examined: number;
  exhausted: boolean;
  scoredLiteral?: true;
}>;

export type PublicFilterConsumerQuery =
  | Readonly<{
      status: 'queried';
      /** Same immutable observation; only a validated native PIT renewal may alter its PIT locator. */
      queried: PublicFilterQueriedObservation;
      /** Retained actual plan, start, original/terminal own-row set and engine execution. */
      execution: string;
      start: PrivacyReductionStart;
      result: SearchResult;
      window: PublicFilterConsumerWindow;
      cost: PublicFilterCost;
    }>
  | Readonly<{ status: 'preparing'; queried: PublicFilterQueriedObservation; cost: PublicFilterCost }>
  | PublicFilterConsumerUnavailable;

/** A page keeps its original START and every contributor and target, including lookahead. */
export type PublicFacetPopulationSupport = Readonly<{
  execution: string;
  rows: readonly Readonly<{ original: string; terminal: string }>[];
}>;
/** A population-only execution has no ordered hit window or hit total. */
export type PublicFacetPopulationExecution =
  | (Omit<Extract<PublicFilterConsumerQuery, { status: 'queried' }>, 'result' | 'window'> & {
      /** Original native join, valid only for this execution's first preparation step. */
      readonly preparedDefinition?: PublicFilterSourceDefinition;
    })
  | Exclude<PublicFilterConsumerQuery, { status: 'queried' }>;

/** Diagnostic only. None of these fields lets a caller publish an ACK or a public response. */
export type PublicFilterConsumerStatus =
  | Readonly<{
      status: 'observed';
      queried: PublicFilterQueriedObservation;
      /** Cut retained with THIS immutable observation, never the newer live target's ACK. */
      covered: PrivacyReductionStart;
      pending: readonly PrivacyReductionHead[];
      changed: readonly PrivacyReductionHead[];
      blocking: readonly Readonly<{
        head: PrivacyReductionHead;
        scope: 'filter_or_order' | 'returned_subject' | 'unresolved';
        phase: 'pending' | 'changed';
      }>[];
      cost: PublicFilterCost;
    }>
  | PublicFilterConsumerUnavailable;

/** Internal identity from a verified cursor or a fresh page's confirmed invalidation. */
export type FacetObservation = Readonly<{ kind: 'continuation' | 'retirement' | 'replacement'; observation: string }>;

export type BookViewSettlement = Readonly<{ registration: string; releaseDigest: string; bootstrap: string }>;

export type PublicFilterConsumerRepair =
  | Readonly<{
      status: 'progress' | 'settled';
      job: PublicFilterConsumerJob;
      /** A verified native enrollment, page or frontier advanced. This permits scheduling only. */
      preparationAdvanced?: true;
      /** Reuse the lease for a committed Type page within the ordinary four turns only. */
      typeFacetPage?: true;
      /** An operational hint. The builder independently verifies the exact adopted Book capture. */
      bookFacet?: import('./facet-discovery-native.ts').BookFacetProperty;
      /** The original background Book settlement can wake publication. */
      bookView?: { target: import('./account-discovery.ts').DiscoveryTarget; settlement: BookViewSettlement };
      cost: PublicFilterCost;
    }>
  | PublicFilterConsumerUnavailable;

/** Closed native boundary; there is no ACK setter, caller repair input or Boolean evaluator. */
export interface PublicFilterConsumerOperations {
  captureDiscovery?(
    request: Readonly<{ plan: DiscoveryConsumerCaptureInput; snapshot: 'pit' | 'prepared' }>,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerCapture>;
  queryDiscovery?(
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    refill?: PublicFilterConsumerRefill,
  ): Promise<DiscoveryConsumerQuery>;
  capture(
    request: Readonly<{
      plan: PublicCanonicalCaptureInput;
      snapshot: 'pit' | 'prepared';
      predecessor?: PublicFilterConsumer;
      /** Host has installed the durable preparation worker for statement facets. */
      scheduleFacet?: true;
      facetObservation?: FacetObservation;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerCapture>;
  query(
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    refill?: PublicFilterConsumerRefill,
  ): Promise<PublicFilterConsumerQuery>;
  executeFacetPopulation?(
    queried: PublicFilterQueriedObservation,
    property: string,
    context: PublicFilterConsumerContext,
    support?: PublicFacetPopulationSupport,
  ): Promise<PublicFacetPopulationExecution>;
  repairStep(job: PublicFilterConsumerJob, context: PublicFilterConsumerContext): Promise<PublicFilterConsumerRepair>;
  readStatus(
    request: Readonly<{ queried: PublicFilterQueriedObservation; execution?: string }>,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerStatus>;
  /** Releases only this retained observation/PIT, after in-flight operations drain. Idempotent. */
  closeObservation(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext): Promise<void>;
  /** A runtime retiring its shared factory supplies the deadline for native disposal. */
  close(context?: PublicFilterConsumerContext): Promise<void>;
}

/** Full same-factory view; legacy Subject consumers need only the original operations. */
export interface PublicDiscoveryConsumerOperations extends PublicFilterConsumerOperations {
  captureDiscovery(
    request: Readonly<{ plan: DiscoveryConsumerCaptureInput; snapshot: 'pit' | 'prepared' }>,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerCapture>;
  queryDiscovery(
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    refill?: PublicFilterConsumerRefill,
  ): Promise<DiscoveryConsumerQuery>;
}

/** Injected native consumer. Source and binding remain supplied owner resources. */
export type PublicFilterConsumerOperationsFactory = (
  config: Readonly<{
    pool: Pool;
    source: PublicFilterSource;
    creditSearch?: CreditSearchSource;
    binding: PublicFilterSourceBinding;
    registry?: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>;
    discoveryAccess?: import('../request/access.ts').Access;
    discoveryTarget?: import('./account-discovery.ts').DiscoveryTarget;
    discoveryPreparation?: 'enrollment' | 'repair';
    discoveryBookView?: true;
    scheduleBookClose?: (close: () => Promise<void>) => boolean;
    subjectLiteralStep?: SubjectLiteralStep;
    search: OpenSearch;
    clock: KernelClock;
    context: PublicFilterConsumerContext;
    physicalTarget: string;
    meaning: PublicFilterProjectionMeaning;
  }>,
) => Promise<PublicDiscoveryConsumerOperations>;
