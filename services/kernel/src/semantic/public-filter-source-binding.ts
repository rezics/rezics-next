import { memoizedValue } from '../memoized.ts';
import { bookProjectionRenewal, captureBookProjectionRepair } from './book-projection-repair.ts';
import { bindSqlOperands, correlateSql } from '../database/pg-parameters.ts';
import { originalOpeningSql } from './public-filter-original-copy.ts';
import { beginTerminalSubjectPopulation } from './public-filter-terminal-population.ts';
import { beginTerminalDiscoveryPopulation } from './public-filter-terminal-discovery.ts';
import { readFileSync } from 'node:fs';
import { bookBindingStep, bookCostShare } from '../request/book-binding-steps.ts';
import { MAX_PAGE_READS } from '@rezics/composition';
import { isDeepStrictEqual } from 'node:util';
import { bookAckAdvanced, bookRepairStepRefusal } from '../search/book-source-observation.ts';
import { createHash, randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  nativePopulationStartId,
  readHandedOffDiscoveryStart,
  readPublicFilterPopulation,
  retainCleanDiscoveryResume,
  retainOriginalOpening,
  type NamedBookPagePlan,
} from './public-filter-coverage-population.ts';
import {
  readOriginalPublicFilterProjectionPage,
  readRetainedPublicFilterProjectionPage,
  retainedPublicFilterProjectionDependenciesCurrent,
} from './public-filter-projection.ts';
import { systemClock } from '../clock.ts';
import { runCommand, noEffect, currentCommand, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readPartition } from '../partition/partition.ts';
import { hasVerifiedReleaseDigest, readRelease, verifiedBaseReleaseBody } from './definition-release-read.ts';
import { withReadTransaction } from './read.ts';
import { taggedDataBytes } from '../database/statement-bytes.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { freeze } from './core/freeze.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { ProblemError } from '../http/problem-error.ts';
import { CommandUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import {
  withBoundedCommandConnection,
  withConnection,
  discardConnection,
  withQueryAccounting,
} from '../database/pool.ts';
import registerSource from './public-filter-source-binding-register.sql';
import defineSource from './public-filter-source-binding-define.sql';
import lookupDefinition from './public-filter-source-binding-lookup.sql';
import readDefinition from './public-filter-source-binding-definition.sql';
import captureBookWithdrawals from './public-filter-book-withdrawals.sql';
import {
  discoveryBookAttachment,
  captureDiscoveryBookWithdrawals,
  captureDiscoveryBookWithdrawalsOnReadyPlacement,
  currentDiscoveryBookCoverage,
  handoffServingPit,
  handoffDiscoveryBookPit,
  handoffDiscoveryBookPitForPage,
  handoffCleanDiscoveryBookPitForPage,
  discoveryBookWithdrawalCaptureCost,
  discoveryBookWithdrawalCurrentKeys,
  DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS,
} from './public-filter-discovery-book-withdrawals.ts';
export { handoffDiscoveryBookPitForPage, handoffCleanDiscoveryBookPitForPage };
import mixedBookRenewal from './public-filter-mixed-book-renewal.sql';
import beginBootstrap from './public-filter-source-binding-begin.sql';
import readBootstrap from './public-filter-source-binding-bootstrap.sql';
import adoptBootstrap from './public-filter-source-binding-adopt.sql';
import abortBootstrap from './public-filter-source-binding-abort.sql';
import {
  cataloguePropertyProofPoints,
  publicFilterCoverageKey,
  publicFilterCoverageKeys,
  PUBLIC_FILTER_CATALOGUE_TEXT_KEYS,
} from './public-filter-coverage-keys.ts';
import { PUBLIC_FILTER_ACCOUNT_DOMAIN } from './public-filter-coverage-maintenance.ts';
import {
  beginPublicFilterCoverageBaseline,
  adoptPublicFilterCoverageBaselinePage,
  adoptPublicFilterRegistrationBaselinePage,
  readPublicFilterRegistrationReceiptPrefix,
  adoptColdEnrollment,
  coldEnrollmentFunding,
  prepareColdEnrollment,
  type ColdEnrollmentRequest,
  type PreparedEnrollmentRange,
} from './public-filter-coverage-baseline.ts';
import {
  readPublicFilterCreationWindow,
  readPublicFilterCreationEvent,
  readPublicFilterCreationEvents,
  publicFilterCreationAction,
  readHeldQuietCommands,
  type PublicFilterCreationWindow,
} from './public-filter-creation-window.ts';
import { publicFilterCreationConsumer } from './public-filter-creation-consumer.ts';
import { mixedCreationPrefixHomes, readPublicFilterCreationPrefix } from './public-filter-creation-prefix.ts';
import {
  confirmPublicFilterRepairTerminal,
  publicFilterRepairPageRoot,
  readPublicFilterRepairVerification,
  readPublicFilterRepairVerificationTip,
  retainPublicFilterRepairVerification,
  readPublicFilterRepairHomeSeal,
  adoptPublicFilterManifestAck,
  readPublicFilterRepairHomeBatches,
  advancePublicFilterRepairAckFrontier,
  PUBLIC_FILTER_REPAIR_ACK_BATCH_LIMIT,
} from './public-filter-repair-chain.ts';
import repairState from './public-filter-source-binding-repair-state.sql';
import repairRead from './public-filter-source-binding-repair-read.sql';
import repairLink from './public-filter-source-binding-repair-link.sql';
import repairProof from './public-filter-source-binding-repair-proof.sql';
import repairSave from './public-filter-source-binding-repair-save.sql';
import repairKeys from './public-filter-source-binding-repair-keys.sql';
import replayEmptyHomes from './public-filter-source-binding-replay-empty-homes.sql';
import repairSourceScan from './public-filter-source-binding-repair-source-scan.sql';
import unselectedBooks from './public-filter-unselected-books.sql';
import unselectedBaselines from './public-filter-unselected-baselines.sql';
import { readHeldCommandRange } from './public-filter-held-command-range.ts';
import { readHeldQuietRange } from './public-filter-held-quiet-range.ts';
import {
  heldRepairHomes,
  readHeldRepairHomes,
  readHeldSubjectOriginals,
} from './public-filter-held-subject-originals.ts';
import repairAccountScan from './public-filter-source-binding-repair-account-scan.sql';
import repairWindowScan from './public-filter-source-binding-repair-window-scan.sql';
import repairAdvance from './public-filter-source-binding-repair-advance.sql';
import repairVersion from './public-filter-source-binding-repair-version.sql';
import repairCurrent from './public-filter-source-binding-repair-current.sql';
import repairRevised from './public-filter-source-binding-repair-revised.sql';
import type { Pool, PoolClient, QueryResult } from 'pg';
import type { Access } from '../access/index.ts';
import { planPublicFilterEnrollment } from './public-filter-preparation-budget.ts';
import type { AccountDiscoveryEnrollment } from '../access/adapters/index.ts';
import {
  retainedAccountDiscoveryRepairCurrent,
  type AccountDiscoveryRepairObservation,
} from '../access/account-discovery-source.ts';
import type {
  DiscoveryConsumerCaptureInput,
  PublicCanonicalCaptureInput,
  PublicFilterConsumerCaptureInput,
  PublicSuggestionCaptureInput,
} from '../search/index.ts';
import type {
  PublicFilterCost,
  PublicFilterDependencyKey,
  PublicFilterProjectionMeaning,
  PublicFilterSource,
  PublicFilterConsumer,
  PublicFilterProjectionObservation,
  PublicFilterProjectionPage,
  PublicFilterRepairLocator,
  PrivacyReductionStart,
  PrivacyReductionObservation,
  PrivacyReductionObservationRequest,
  PublicFilterProjectionFrontier,
} from './public-filter-source-contract.ts';
import type {
  BookPitAdoptionBinding,
  NativeSourceBindingPorts,
  PublicFilterConsumerContext,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
  SourceBindingBookRegistrationReplay,
  SourceBindingRetainedDefinition,
  SourceBindingCustodyDefinition,
  SourceBindingCustodyExecution,
  SourceBindingRepairSettlement,
  SourceBindingFailureReason,
} from './source-binding-port.ts';
import { DISCOVERY_BOOK_RANK_SCOPED_KEYS, type RankedBookPitOwner } from './contract/book-rank.ts';
import {
  analyzedBookPitClaim,
  openRankedBookPitClaim,
  openScopedBookPitClaim,
  scopedBookRankClaimKeys,
  scopedBookRankClaimPoints,
} from './public-filter-book-rank-claim.ts';
export { openRankedBookPitClaim, openScopedBookPitClaim };
import { readPublicFilterSourceDefinition, sourceBindingApplication } from './source-binding-application.ts';
export { readPublicFilterSourceDefinition };
import {
  hasPublicFilterMeaningShape,
  terminalSubjectCandidateLimit,
  terminalKeywordOperand,
} from './public-filter-source-contract.ts';
/** Internal native receipt, resolved from the original independently verified
 * home/window chain. Never accepted by a public callable or a caller ACK setter.
 */
type PublicFilterRepairBaseline = Readonly<{
  bootstrap: string;
  registration: string;
  registrationPartition: number;
  observation: string;
  execution: string;
  settlement: string;
  consumer: string;
  physicalTarget: string;
  incarnation: string;
}>;
type PublicFilterRepairHome = Readonly<{
  home: number;
  epoch: number;
  receipt: string;
  source_position: string;
  enqueue: string;
  revision: string | null;
  claim_revision: string | null;
}>;

/** ACK only this original baseline's complete prefix. Subsequent Source positions
 * and native enqueue revisions remain obligations even if delivered meanwhile.
 * Apply and ACK serialize on the SAME registration and coverage-summary locks.
 */
async function acknowledgePublicFilterRepairBaseline(
  pool: Pool,
  baseline: PublicFilterRepairBaseline,
  homes: readonly PublicFilterRepairHome[],
  deadline: number,
): Promise<void> {
  requireAccessDeadline(deadline);
  if (
    !homes.length ||
    homes.length > PUBLIC_FILTER_REPAIR_ACK_BATCH_LIMIT ||
    homes.some((home, index) => home.home !== homes[0]!.home + index)
  )
    throw new TypeError('Receiver ACK requires a bounded contiguous home range');
  const firstHome = homes[0]!.home;
  const afterHome = firstHome + homes.length;
  return withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query(`SET LOCAL statement_timeout = '${Math.max(1, Math.floor(deadline - Date.now()))}ms'`);
      // Each lock consumes the preceding locked key: owner and enrollment,
      // then target, then registration. The receiver update uses a fresh statement.
      const authority = await client.query(
        `/* semantic.native-keyed:4:7 */
         WITH owner AS MATERIALIZED (
           SELECT p.partition_no FROM core.partition p
           JOIN semantic.public_filter_home_enrollment e ON
             (e.partition_no,e.bootstrap)=(p.partition_no,$2::uuid)
           WHERE p.partition_no=$1 AND p.write_state='active' AND e.complete AND e.owner_epoch=p.epoch
           FOR SHARE OF p,e
         ), target AS MATERIALIZED (
           SELECT locked.* FROM owner CROSS JOIN LATERAL (
             SELECT t.partition_no,t.physical_target FROM search.public_filter_target t
             WHERE (t.partition_no,t.physical_target)=(owner.partition_no,$3) AND t.incarnation=$4
             FOR SHARE OF t
           ) locked
         )
         SELECT registration.id FROM target
         CROSS JOIN LATERAL (
           SELECT r.id FROM search.public_filter_registration r
           WHERE (r.partition_no,r.id)=(target.partition_no,$5)
             AND r.physical_target=target.physical_target
             AND r.state='active' AND r.consumer=$6
           FOR UPDATE OF r
         ) registration`,
        [
          baseline.registrationPartition,
          baseline.bootstrap,
          baseline.physicalTarget,
          baseline.incarnation,
          baseline.registration,
          baseline.consumer,
        ],
      );
      if (authority.rowCount !== 1) throw new CommandUnavailableError('fenced', baseline.registrationPartition);
      // Lock and confirm the whole original receiver prefix before changing it.
      // Later obligations remain behind their actual native revision and position.
      // Give the cold planner index bounds even before it has registration statistics.
      const acknowledged = await client.query(
        `/* semantic.native-keyed:${3 * homes.length}:${10 * homes.length}:${homes.length} */
         WITH eligible AS MATERIALIZED (
           SELECT x.* FROM jsonb_to_recordset($3::jsonb) AS x(
             home integer,epoch integer,receipt text,source_position bigint,
             enqueue bigint,revision bigint,claim_revision bigint)
           JOIN search.public_filter_coverage_home h
             ON (h.partition_no,h.registration,h.source_home)=($1,$2,x.home)
           JOIN search.public_filter_coverage_baseline b
             ON (b.partition_no,b.registration,b.bootstrap,b.source_home)=($1,$2,$4::uuid,x.home)
           WHERE h.source_home >= $8 AND h.source_home < $9
             AND b.source_home >= $8 AND b.source_home < $9
             AND h.source_epoch=x.epoch AND h.baseline_bootstrap=$4
             AND b.receipt=x.receipt AND b.source_epoch=x.epoch
             AND b.source_position=x.source_position AND b.native_enqueue_revision=x.enqueue
             AND b.native_revision IS NOT DISTINCT FROM x.revision
             AND b.native_claim_revision IS NOT DISTINCT FROM x.claim_revision
             AND h.acknowledged_position<=x.source_position AND h.acknowledged_native_enqueue<=x.enqueue
           ORDER BY h.source_home FOR UPDATE OF h
         )
         UPDATE search.public_filter_coverage_home h SET
           acknowledged_position=x.source_position,acknowledged_native_enqueue=x.enqueue,
           acknowledged_native_revision=x.revision,acknowledged_native_claim_revision=x.claim_revision,
           acknowledged_baseline=$4::uuid,
           acknowledged_observation=$5,acknowledged_execution=$6,acknowledged_settlement=$7,
           behind=(h.relevant_position>x.source_position OR h.native_enqueue_revision>x.enqueue
             OR h.native_revision IS DISTINCT FROM x.revision
             OR h.native_claim_revision IS DISTINCT FROM x.claim_revision)
         FROM eligible x
         WHERE (h.partition_no,h.registration,h.source_home)=($1,$2,x.home)
           AND h.source_home >= $8 AND h.source_home < $9
           AND (SELECT count(*) FROM eligible)=jsonb_array_length($3::jsonb)
         RETURNING h.source_home`,
        [
          baseline.registrationPartition,
          baseline.registration,
          JSON.stringify(homes),
          baseline.bootstrap,
          baseline.observation,
          baseline.execution,
          baseline.settlement,
          firstHome,
          afterHome,
        ],
      );
      if (acknowledged.rowCount !== homes.length)
        throw new CommandUnavailableError('contention', baseline.registrationPartition);
      requireAccessDeadline(deadline);
      await client.query('COMMIT');
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        discardConnection(client, rollbackError as Error);
      }
      throw error;
    }
  });
}

/** Agreed additive native binding handoff. The Source producer owns all implementation. */
export type JoinedPopulationRequest =
  | Readonly<{
      kind: 'queried';
      phase: 'start' | 'status';
      queried: PublicFilterQueriedObservation;
    }>
  | Readonly<{
      kind: 'queried';
      phase: 'final';
      queried: PublicFilterQueriedObservation;
      execution: string;
    }>;

/** Same native head reader, with one role snapshot for an admitted set of Book pages. */
export type PagePopulationRequest = Readonly<{
  kind: 'page';
  members: readonly Extract<PrivacyReductionObservationRequest, { kind: 'population' }>[];
}>;

export interface PublicFilterNativeSource extends PublicFilterSource {
  resolvePublicFilterDefinition(
    request: Readonly<{
      meaning: PublicFilterProjectionMeaning;
      capture: PublicCanonicalCaptureInput;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    | Readonly<{
        status: 'bound';
        definition: SourceBindingCustodyDefinition<PublicCanonicalCaptureInput>;
        cost: PublicFilterCost;
      }>
    | PublicFilterConsumerUnavailable
  >;
  readPrivacyReductionHeads(request: PagePopulationRequest): Promise<readonly PrivacyReductionObservation[]>;
  readPrivacyReductionHeads(request: PrivacyReductionObservationRequest): Promise<PrivacyReductionObservation>;
  readPrivacyReductionHeads(
    request: JoinedPopulationRequest,
    context: PublicFilterConsumerContext,
  ): Promise<PrivacyReductionObservation>;
}

export type NativePublicSource = Readonly<{
  id: string;
  partition: number;
  epoch: number;
  configuration: string;
}>;
/** Immutable root input. Refill size/frontier belongs to Search's retained execution lineage. */
export type PublicFilterSourceCaptureInput =
  | PublicFilterConsumerCaptureInput
  | DiscoveryConsumerCaptureInput
  | PublicSuggestionCaptureInput;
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
  readRepairStep?(
    request: NativeSourceRepairStepRead,
    context: PublicFilterConsumerContext,
  ): Promise<NativeSourceRepairStepVerification>;
  readRepairReceipt?(
    request: NativeSourceRepairRead,
    context: PublicFilterConsumerContext,
  ): Promise<NativeSourceRepairVerification>;
  beginTerminalDiscovery?(
    request: Readonly<{
      source: PublicFilterSource;
      meaning: PublicFilterProjectionMeaning;
      capture: DiscoveryConsumerCaptureInput;
      target: string;
      incarnation: string;
      allocation: string;
      pinnedBootstrap?: string;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    | Readonly<{
        start: object;
        directory: string;
        observe(receipt: object): Promise<(() => Promise<boolean>) | undefined>;
      }>
    | undefined
  >;
  beginTerminalSubject?(
    request: Readonly<{
      source: PublicFilterSource;
      meaning: PublicFilterProjectionMeaning;
      capture: PublicFilterConsumerCaptureInput | PublicSuggestionCaptureInput;
      scopedSuggestion?: true;
      target: string;
      incarnation: string;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    Readonly<{ start: object; observe(receipt: object): Promise<(() => Promise<boolean>) | undefined> }> | undefined
  >;
  /** Attach a visitor request and qualify its sole opener before releasing the transaction. */
  beginBookRequest?(
    request: Readonly<{
      source: PublicFilterSource;
      meaning: PublicFilterProjectionMeaning;
      capture: DiscoveryConsumerCaptureInput;
      target: Readonly<{ prefix: string; generation: number; uuid: string; incarnation: string }>;
      prepareOpen(
        registration: string,
        bootstrap: PublicSourceBootstrap,
        attachedInputKeys: number,
      ): Readonly<
        | {
            work: string;
            scoped: boolean;
            retryPendingRank?: true;
            terms?: { counts: readonly [number, number]; slot: number };
          }
        | { reason: PublicFilterConsumerUnavailable['reason'] }
      >;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    | (Extract<NativePublicFilterPreparation, { status: 'begun' }> & {
        rankedOpen: Readonly<
          (
            | { rankedOwner: RankedBookPitOwner }
            | { retry: () => Promise<RankedBookOpen | PublicFilterBindingFailure> }
          ) & {
            cost: PublicFilterCost;
          }
        >;
      })
    | Readonly<{ status: 'not_covered'; cost: PublicFilterCost }>
    | Readonly<{
        status: 'rank_unavailable';
        reason: PublicFilterConsumerUnavailable['reason'];
        cost: PublicFilterCost;
      }>
    | PublicFilterBindingFailure
  >;
  /** Read an already retained definition through the current Source owner. */
  readDefinition?(
    request: Readonly<{ source: PublicFilterSource; id: string }>,
    context: PublicFilterConsumerContext,
  ): ReturnType<PublicFilterSourceBinding['resolve']>;
  resolve(
    request: Readonly<{
      source: PublicFilterSource;
      meaning: PublicFilterProjectionMeaning;
      capture: PublicFilterSourceCaptureInput;
      readOnly?: boolean;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    | Readonly<{
        status: 'resolved';
        definition: PublicFilterSourceDefinition;
        cost: PublicFilterCost;
      }>
    | PublicFilterBindingFailure
  >;
  join(
    request: Readonly<{
      queried: PublicFilterQueriedObservation;
      execution?: string;
      /** The mixed page protocol checks current coverage at START and FINAL. */
      mixedCoveragePage?: true;
    }>,
    context: PublicFilterConsumerContext,
  ): Promise<
    | Readonly<{
        status: 'joined';
        bookPopulation?: string;
        bookRequest?: BoundBookRequest;
        definition: PublicFilterSourceDefinition;
        queried: PublicFilterQueriedObservation;
        covered: PrivacyReductionStart;
        execution: SourceBindingCustodyExecution | null;
        cost: PublicFilterCost;
      }>
    | PublicFilterBindingFailure
  >;
}>;

/** Source-owned bootstrap state; the consumer and retained observation remain Search-owned. */
type BoundBookRequest = Readonly<{ capture: DiscoveryConsumerCaptureInput; encoded: string }>;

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
export type PublicSourceBootstrapResult =
  | Readonly<{
      status: 'begun';
      bootstrap: PublicSourceBootstrap;
      cost: PublicFilterCost;
    }>
  | PublicFilterBindingFailure;
export type PublicSourceBootstrapRecovery =
  | Readonly<{
      status: 'begun';
      bootstrap: PublicSourceBootstrap;
      queried: null;
      cost: PublicFilterCost;
    }>
  | Readonly<{
      status: 'adopted';
      bootstrap: PublicSourceBootstrap;
      queried: PublicFilterQueriedObservation;
      cost: PublicFilterCost;
    }>
  | Readonly<{ status: 'pending'; cost: PublicFilterCost }>
  | PublicFilterBindingFailure;
const nativeSourceRepairReceipt: unique symbol = Symbol('native Source repair receipt');
/** Durable original-module locator. Its fields locate evidence; none certifies completion. */
export type NativeSourceRepairLocator = Readonly<{
  bootstrap: string;
  execution: string;
  step: string;
  locatorDigest: string;
}>;
export type NativeSourceRepairReceipt = NativeSourceRepairLocator & Readonly<{ [nativeSourceRepairReceipt]: true }>;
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
export type NativeSourceRepairStepVerification =
  | Readonly<{
      status: 'verified';
      step: string;
      predecessor: string | null;
      frontier: string | null;
      complete: boolean;
      receipts: readonly NativeSourceRepairLocator[];
      cost: PublicFilterCost;
    }>
  | PublicFilterBindingFailure;
export type NativeSourceRepairVerification =
  | Readonly<{
      status: 'verified';
      repair: PublicSourceRepair;
      cost: PublicFilterCost;
    }>
  | PublicFilterBindingFailure;
export type PublicSourceRepair = Readonly<{
  kind: 'local' | 'foreign';
  locator: PublicFilterRepairLocator;
  source: PublicFilterProjectionObservation;
  projection: PublicFilterProjectionPage;
  receipt: NativeSourceRepairReceipt;
}>;
export type PublicSourceRepairPage =
  | Readonly<{
      status: 'progress';
      repairs: readonly PublicSourceRepair[];
      frontier: string;
      cost: PublicFilterCost;
    }>
  | Readonly<{
      status: 'complete';
      repairs: readonly PublicSourceRepair[];
      frontier: null;
      cost: PublicFilterCost;
    }>
  | PublicFilterBindingFailure;
export type NativeBookPreparation = {
  source: PublicFilterSource;
  meaning: PublicFilterProjectionMeaning;
  capture: PublicFilterSourceCaptureInput;
  consumer: PublicFilterConsumer;
  snapshot: 'pit' | 'prepared';
  definition: PublicFilterSourceDefinition;
  inputLimit: number;
};
export type PublicFilterSourceBootstrapBinding = PublicFilterSourceBinding &
  Readonly<{
    readRepairStep(
      request: NativeSourceRepairStepRead,
      context: PublicFilterConsumerContext,
    ): Promise<NativeSourceRepairStepVerification>;
    /** Acyclic Source verification. Reads basic Search custody, never Search settlement. */
    readRepairReceipt(
      request: NativeSourceRepairRead,
      context: PublicFilterConsumerContext,
    ): Promise<NativeSourceRepairVerification>;
    begin(
      request: Readonly<{
        source: PublicFilterSource;
        meaning: PublicFilterProjectionMeaning;
        capture: PublicFilterSourceCaptureInput;
        consumer: PublicFilterConsumer;
        snapshot: 'pit' | 'prepared';
      }>,
      context: PublicFilterConsumerContext,
    ): Promise<PublicSourceBootstrapResult>;
    adopt(
      request: Readonly<{
        bootstrap: string;
        queried: PublicFilterQueriedObservation;
      }>,
      context: PublicFilterConsumerContext,
    ): Promise<
      | Readonly<{
          status: 'adopted';
          bootstrap: PublicSourceBootstrap;
          queried: PublicFilterQueriedObservation;
          cost: PublicFilterCost;
        }>
      | PublicFilterBindingFailure
    >;
    /** Fence only an expired, unadopted serving observation before Search drains its original physical copies. */
    fenceExpiredRegistration?(
      request: Readonly<{ bootstrap: string; registration: string; work: string }>,
      context: PublicFilterConsumerContext,
    ): Promise<Readonly<{ status: 'fenced' | 'pending'; cost: PublicFilterCost }> | PublicFilterBindingFailure>;
    /** Finish the original Search handoff after Source committed adoption and its serving request ended. */
    releaseAdoptedRegistration?(
      request: Readonly<{ bootstrap: string; registration: string; observation: string; work: string }>,
      context: PublicFilterConsumerContext,
    ): Promise<
      | Readonly<{ status: 'released' | 'pending'; cost: PublicFilterCost }>
      | Readonly<{ status: 'closing'; observations: readonly PublicFilterQueriedObservation[]; cost: PublicFilterCost }>
      | PublicFilterBindingFailure
    >;
    abort(
      request: Readonly<{
        bootstrap: string;
        closedPreparation?: Readonly<{
          registration: string;
          observation: string;
          work: string;
          populationJob?: string;
        }>;
      }>,
      context: PublicFilterConsumerContext,
    ): Promise<Readonly<{ status: 'aborted' | 'pending'; cost: PublicFilterCost }> | PublicFilterBindingFailure>;
    recover(
      request: Readonly<{ bootstrap: string }>,
      context: PublicFilterConsumerContext,
    ): Promise<PublicSourceBootstrapRecovery>;
    repairPage(
      request: Readonly<{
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
      }>,
      context: PublicFilterConsumerContext,
    ): Promise<PublicSourceRepairPage>;
    settleMixed?(
      request: Readonly<{ bootstrap: string; queried: PublicFilterQueriedObservation; execution: string }>,
      context: PublicFilterConsumerContext,
      spent: PublicFilterCost & Readonly<{ bytes: number }>,
    ): Promise<Awaited<ReturnType<PublicFilterSourceBinding['join']>> & { advanced?: boolean }>;
    settle(
      request: Readonly<{
        bootstrap: string;
        queried: PublicFilterQueriedObservation;
        execution: string;
      }>,
      context: PublicFilterConsumerContext,
      spent?: PublicFilterCost & Readonly<{ bytes: number }>,
    ): Promise<Awaited<ReturnType<PublicFilterSourceBinding['join']>> & { advanced?: boolean }>;
  }>;

/** Original Source operands retained for one Search generation job. No engine state is copied. */
export type NativePublicFilterPublication = Readonly<{
  job: string;
  bootstrap: string;
  queried: PublicFilterQueriedObservation;
  execution: string;
}>;
export type NativePublicFilterPublicationRequest = NativePublicFilterPublication | Readonly<{ job: string }>;
type NativePublicationSpent = Readonly<Pick<BindingCost, 'inputKeys' | 'bytes'>>;
export type NativePublicFilterPublicationCompletion =
  | Readonly<{
      status: 'pending';
      publication: NativePublicFilterPublication;
      reason: PublicFilterBindingFailure['reason'];
      advanced?: boolean;
      ackAttempted?: true;
      cost: PublicFilterCost;
    }>
  | Readonly<{
      status: 'complete';
      publication: NativePublicFilterPublication;
      definition: PublicFilterSourceDefinition;
      covered: PrivacyReductionStart;
      execution: NonNullable<
        Extract<Awaited<ReturnType<PublicFilterSourceBinding['join']>>, { status: 'joined' }>['execution']
      >;
      observation: Extract<PrivacyReductionObservation, { status: 'observed' }>;
      terminal: Readonly<{ step: string; root: string }>;
      settlement: SourceBindingRepairSettlement;
      cost: PublicFilterCost;
    }>
  | PublicFilterBindingFailure;
const nativePublicationCompletions = new WeakMap<
  PublicFilterSourceBinding,
  (
    request: NativePublicFilterPublicationRequest,
    context: PublicFilterConsumerContext,
    spent?: NativePublicationSpent,
  ) => Promise<NativePublicFilterPublicationCompletion>
>();

/** Resolve the persisted original job/cut, then independently read its native completion.
 * Search calls this from its existing publication writer fence. The result grants no activation.
 */
/** Public constructor resolves through the application installed by Semantic composition. */
export function createPublicFilterSourceBinding(
  pool: Pool,
  routing: Uint8Array,
  access: Access,
): PublicFilterSourceBootstrapBinding {
  return sourceBindingApplication().createBinding(pool, routing, access);
}

export async function readNativePublicFilterPublicationCompletion(
  binding: PublicFilterSourceBinding,
  request: NativePublicFilterPublicationRequest,
  context: PublicFilterConsumerContext,
  spent?: NativePublicationSpent,
): Promise<NativePublicFilterPublicationCompletion> {
  const read = nativePublicationCompletions.get(binding);
  return read
    ? read(request, context, spent)
    : {
        status: 'unready',
        reason: 'source_missing',
        cost: publicFilterBindingCost(),
      };
}

/** Internal native preparation handoff; the bootstrap remains the original persisted Source cut. */
type SubjectEnrollment = Readonly<{
  consumer: PublicFilterConsumer;
  source: PublicFilterSourceDefinition['source'];
  registration: { partition: number; id: string };
  capturingOnly?: true;
}>;
type PublishedCoverageMode =
  | true
  | 'reconcile'
  | 'independent-pit'
  | 'discovery-book-pit'
  | 'discovery-book-attach-only';
type RankedBookWorkParts = (claim: string) => readonly [string, string] | undefined;
type ReserveFacet = (client: PoolClient, bootstrap: PublicSourceBootstrap) => Promise<boolean>;
type RankedBookOpen = Readonly<{
  unopened: boolean;
  cost: PublicFilterCost;
  rankPending?: true;
  rankedOwner?: RankedBookPitOwner;
}>;
type NativePreparationInput =
  | (Parameters<PublicFilterSourceBootstrapBinding['begin']>[0] &
      Readonly<{
        inputLimit?: number;
        usePublishedCoverage?: PublishedCoverageMode;
        definition?: PublicFilterSourceDefinition;
        /** A missing fixed asset registration still permits the visitor's own original. */
        assetRegistration?: string | null;
        bookRegistrationReplay?: SourceBindingBookRegistrationReplay;
        rankedBookWorkParts?: RankedBookWorkParts;
        reserveFacet?: ReserveFacet;
      }>)
  | Readonly<{
      bootstrap: string;
      inputLimit?: number;
      subjectEnrollment?: SubjectEnrollment;
      coldEnrollment?: ColdEnrollmentRequest;
      recovery?: PublicSourceBootstrapRecovery;
    }>;
export type FreshPitTransfer = (
  queried: PublicFilterQueriedObservation,
  previousWork: string,
  adoptedWork: string,
  page?: Readonly<{
    context: PublicFilterConsumerContext;
    plan(handoffCost: PublicFilterCost): Promise<void>;
  }>,
) => Promise<
  { transferred: boolean; cost: PublicFilterCost; started?: PrivacyReductionObservation } | PublicFilterBindingFailure
>;
export type FreshPitBookAdoption = Readonly<{
  binding: BookPitAdoptionBinding;
  start(
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    plan: NamedBookPagePlan,
  ): Promise<PrivacyReductionObservation>;
}>;
// An active Book attachment can spend the named proof before trying mixed coverage.
const bookAttachPoints = 50;
const bookAttachKeys = 70;
export type NativePublicFilterPreparation =
  | (Extract<PublicSourceBootstrapResult, { status: 'begun' }> & {
      enrollmentAdvanced?: true;
      freshPit?: Readonly<{
        independent?: true;
        transfer?: FreshPitTransfer;
        bookAdoption?: FreshPitBookAdoption;
        withdrawnDiscoveryBooks?: readonly string[];
        attachedRank?: RankedBookOpen;
        unopened(
          initialWork?: string,
          rankedBook?: true | 'scoped',
        ): Promise<RankedBookOpen | PublicFilterBindingFailure>;
        adopt(queried: PublicFilterQueriedObservation): ReturnType<PublicFilterSourceBootstrapBinding['adopt']>;
      }>;
    })
  | PublicFilterBindingFailure
  | Readonly<{ status: 'repairing'; bootstrapId: string; cost: PublicFilterCost }>
  | Readonly<{
      status: 'preparing';
      bootstrap: PublicSourceBootstrap;
      enrollmentAdvanced: boolean;
      cost: PublicFilterCost;
    }>;
type NativePreparationResult =
  | NativePublicFilterPreparation
  | Readonly<{ status: 'enrollment-sealed'; cost: PublicFilterCost }>
  | Readonly<{ status: 'ranges-prepared'; ranges: readonly PreparedEnrollmentRange[]; cost: BindingCost }>
  | Readonly<{ status: 'range-adopted' | 'range-pending'; cost: BindingCost }>;
const nativePreparations = new WeakMap<
  PublicFilterSourceBinding,
  (input: NativePreparationInput, context: PublicFilterConsumerContext) => Promise<NativePreparationResult>
>();

// These private factory associations locate original native bodies. The bodies
// resolve persisted custody and owner facts on every call; the association is
// neither a repair receipt nor population/serving authority.
const nativeAccountRepairs = new WeakMap<
  PublicFilterSourceBinding,
  (
    request: NativeSourceRepairStepRead,
    context: PublicFilterConsumerContext,
  ) => Promise<
    Readonly<{
      account: AccountDiscoveryRepairObservation | null;
      cost: PublicFilterCost;
    }>
  >
>();
type SubjectRepairWriterObligation = Pick<
  PublicFilterProjectionObservation,
  'subject' | 'partition' | 'epoch' | 'position'
>;
type NativeRepairEvidence = Readonly<{
  repairs: readonly PublicSourceRepair[];
  account: AccountDiscoveryRepairObservation | null;
  subject?: SubjectRepairWriterObligation;
  nextScan?: Readonly<{ inputKeys: number; bytes: number }>;
}>;
// A verified response may carry bodies already checked by that invocation.
// A copied response or another binding cannot recover this evidence.
const publicFilterRepairEvidence = new WeakMap<
  Extract<NativeSourceRepairStepVerification, { status: 'verified' }>,
  Readonly<{ binding: PublicFilterSourceBinding; evidence: NativeRepairEvidence }>
>();

export function nativePublicFilterRepairEvidence(
  binding: PublicFilterSourceBinding,
  step: Extract<NativeSourceRepairStepVerification, { status: 'verified' }>,
): NativeRepairEvidence | undefined {
  const evidence = publicFilterRepairEvidence.get(step);
  return evidence?.binding === binding ? evidence.evidence : undefined;
}

type NativeRepairStartInput = Readonly<{
  bootstrap: string;
  queried: PublicFilterQueriedObservation;
  publicationJob?: string;
}>;
const nativeRepairStarts = new WeakMap<
  PublicFilterSourceBinding,
  (
    request: NativeRepairStartInput,
    context: PublicFilterConsumerContext,
  ) => Promise<Readonly<{ start: PrivacyReductionStart; cost: PublicFilterCost }>>
>();
const nativeRepairJoins = new WeakMap<PublicFilterSourceBinding, PublicFilterSourceBinding['join']>();
type RepairAccountReadPlan = Readonly<{
  ids: readonly string[];
  charge(cost?: PublicFilterCost): void;
}>;
type RepairReadBatch = <T>(
  input: Omit<NativeSourceRepairStepRead, 'predecessor'>,
  context: PublicFilterConsumerContext,
  read: () => Promise<T>,
  accounts?: RepairAccountReadPlan,
) => Promise<T>;
const nativeRepairReadBatches = new WeakMap<PublicFilterSourceBinding, RepairReadBatch>();

/** Share the immutable execution join within an independent Search settlement.
 * Each Source step still checks its predecessor, owner data and current cut.
 */
export function withNativePublicFilterRepairReadBatch<T>(
  binding: PublicFilterSourceBinding,
  input: Omit<NativeSourceRepairStepRead, 'predecessor'>,
  context: PublicFilterConsumerContext,
  read: () => Promise<T>,
  accounts?: RepairAccountReadPlan,
): Promise<T> {
  return nativeRepairReadBatches.get(binding)?.(input, context, read, accounts) ?? read();
}

export function hasNativePublicFilterRepair(binding: PublicFilterSourceBinding): boolean {
  return nativeRepairJoins.has(binding);
}

export async function joinNativePublicFilterRepair(
  binding: PublicFilterSourceBinding,
  request: Parameters<PublicFilterSourceBinding['join']>[0],
  context: PublicFilterConsumerContext,
) {
  return nativeRepairJoins.get(binding)?.(request, context) ?? null;
}

export async function readNativePublicFilterAccountRepair(
  binding: PublicFilterSourceBinding,
  request: NativeSourceRepairStepRead,
  context: PublicFilterConsumerContext,
) {
  return nativeAccountRepairs.get(binding)?.(request, context) ?? null;
}
export async function readNativePublicFilterRepairStart(
  binding: PublicFilterSourceBinding,
  request: NativeRepairStartInput,
  context: PublicFilterConsumerContext,
) {
  return nativeRepairStarts.get(binding)?.(request, context) ?? null;
}

const nativeBookPageRestorations = new WeakMap<PublicFilterSourceBinding, PublicFilterSourceBinding['join']>();
type LiteralDelivery = Readonly<{
  literalDelivery: PublicFilterQueriedObservation;
  source: PublicFilterSource;
  registration: string;
}>;
const nativeLiteralDeliveries = new WeakMap<
  PublicFilterSourceBinding,
  (
    input: LiteralDelivery,
    context: PublicFilterConsumerContext,
  ) => ReturnType<PublicFilterSourceBootstrapBinding['adopt']>
>();
const nativeBookPreparations = new WeakMap<
  PublicFilterSourceBinding,
  (
    members: readonly NativeBookPreparation[],
    context: PublicFilterConsumerContext,
  ) => Promise<NativePublicFilterPreparation[]>
>();
type BookPreparationGroup = { members: readonly NativeBookPreparation[] };

/** A private factory association locates the native body. Each child still resolves its registration and cut. */
export function advanceNativePublicFilterPreparation(
  binding: PublicFilterSourceBinding,
  input: LiteralDelivery,
  context: PublicFilterConsumerContext,
): Promise<Awaited<ReturnType<PublicFilterSourceBootstrapBinding['adopt']>> | null>;
export function advanceNativePublicFilterPreparation(
  binding: PublicFilterSourceBinding,
  input: { pageObservation: PublicFilterQueriedObservation },
  context: PublicFilterConsumerContext,
): Promise<Awaited<ReturnType<PublicFilterSourceBinding['join']>> | null>;
export function advanceNativePublicFilterPreparation(
  binding: PublicFilterSourceBinding,
  input: BookPreparationGroup,
  context: PublicFilterConsumerContext,
): Promise<NativePublicFilterPreparation[] | null>;
export function advanceNativePublicFilterPreparation(
  binding: PublicFilterSourceBinding,
  input: {
    bootstrap: string;
    inputLimit: number;
    subjectEnrollment: SubjectEnrollment;
    coldEnrollment: ColdEnrollmentRequest;
  },
  context: PublicFilterConsumerContext,
): Promise<NativePreparationResult | null>;
export function advanceNativePublicFilterPreparation(
  binding: PublicFilterSourceBinding,
  input: { bootstrap: string; inputLimit?: number; subjectEnrollment: SubjectEnrollment },
  context: PublicFilterConsumerContext,
): Promise<NativePreparationResult | null>;
export function advanceNativePublicFilterPreparation(
  binding: PublicFilterSourceBinding,
  input:
    | Exclude<NativePreparationInput, { bootstrap: string }>
    | { bootstrap: string; inputLimit?: number; recovery?: PublicSourceBootstrapRecovery },
  context: PublicFilterConsumerContext,
): Promise<NativePublicFilterPreparation | null>;
export async function advanceNativePublicFilterPreparation(
  binding: PublicFilterSourceBinding,
  input:
    | NativePreparationInput
    | BookPreparationGroup
    | LiteralDelivery
    | { pageObservation: PublicFilterQueriedObservation },
  context: PublicFilterConsumerContext,
) {
  if ('literalDelivery' in input) return nativeLiteralDeliveries.get(binding)?.(input, context) ?? null;
  if ('pageObservation' in input)
    return nativeBookPageRestorations.get(binding)?.({ queried: input.pageObservation }, context) ?? null;
  if ('members' in input) return nativeBookPreparations.get(binding)?.(input.members, context) ?? null;
  return nativePreparations.get(binding)?.(input, context) ?? null;
}

type BindingCost = { -readonly [K in keyof PublicFilterCost]: number } & {
  statements: number;
  rows: number;
  bytes: number;
  engineRequests: number;
};
function publicFilterBindingCost(): BindingCost {
  return {
    statements: 0,
    rows: 0,
    bytes: 0,
    engineRequests: 0,
    inputKeys: 0,
    candidates: 0,
    accessPoints: 0,
    dependencyPoints: 0,
    engineSearches: 0,
    engineIteratorSteps: 0,
    outputSlots: 0,
    resultWrites: 0,
    frontierWrites: 0,
  };
}
function addCost(target: BindingCost, value: PublicFilterCost): void {
  for (const key of Object.keys(target) as (keyof BindingCost)[]) {
    const amount = (value as Partial<BindingCost>)[key];
    if (amount !== undefined) target[key] += amount;
  }
}
// Tagged, sorted encoding preserves explicit undefined and bigint without reserving caller JSON keys.
function encode(value: unknown): string {
  function pack(entry: unknown): unknown {
    if (entry === undefined) return ['undefined'];
    if (typeof entry === 'bigint') return ['bigint', String(entry)];
    if (Array.isArray(entry)) return ['array', entry.map(pack)];
    if (entry !== null && typeof entry === 'object')
      return [
        'object',
        Object.keys(entry)
          .sort()
          .map((key) => [key, pack((entry as Record<string, unknown>)[key])]),
      ];
    if (typeof entry === 'number' && !Number.isFinite(entry)) throw new TypeError('Finite input required');
    if (typeof entry === 'function' || typeof entry === 'symbol') throw new TypeError('Data input required');
    return ['value', entry];
  }
  return JSON.stringify(pack(value));
}
function decode<T>(value: string): T {
  function unpack(entry: any): unknown {
    if (entry[0] === 'undefined') return undefined;
    if (entry[0] === 'bigint') return BigInt(entry[1]);
    if (entry[0] === 'array') return entry[1].map(unpack);
    if (entry[0] === 'object')
      return Object.fromEntries(entry[1].map(([key, child]: [string, unknown]) => [key, unpack(child)]));
    if (entry[0] === 'value') return entry[1];
    throw new TypeError('Invalid stored Source data');
  }
  return unpack(JSON.parse(value)) as T;
}
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
/** Claim the ordinary prepared request identity in the membership transaction.
 * A concurrent old-format begin uses the same unique capturing index.
 */
export async function reserveHeldSubjectBootstrap(
  db: CommandTransaction,
  member: { birth: string; bootstrap: string; consumer: PublicFilterConsumer },
) {
  const { birth, bootstrap, consumer } = member;
  if (!consumer.readDefinition) throw new BindingError('definition_missing');
  const requestKey = hash(encode({ consumer, snapshot: 'prepared' }));
  const original = await db.query<{ bootstrap: string; read_definition: string; consumer: string; admitted: boolean }>(
    `SELECT b.bootstrap,b.read_definition,b.consumer,
       EXISTS (SELECT FROM semantic.subject_source_preparation_v1 s WHERE (s.birth,s.bootstrap)=($2,b.bootstrap)) AS admitted
     FROM semantic.public_filter_bootstrap b WHERE b.partition_no=0 AND b.request_key=$1 AND b.snapshot_kind='prepared'
     LIMIT 2`,
    [requestKey, birth],
  );
  if (original.rows.length) {
    const row = original.rows[0]!;
    if (
      original.rows.length !== 1 ||
      !row.admitted ||
      row.bootstrap !== bootstrap ||
      row.read_definition !== consumer.readDefinition ||
      row.consumer !== encode(consumer)
    )
      throw new BindingError('binding_mismatch');
    return;
  }
  const [created] = await nativeSourceQuery(db, beginBootstrap, {
    bootstrap,
    read_definition: consumer.readDefinition,
    request_key: requestKey,
    consumer: encode(consumer),
    snapshot_kind: 'prepared',
    mixed: false,
  });
  if (created !== bootstrap) throw new BindingError('binding_mismatch');
  await db.query('INSERT INTO semantic.subject_source_preparation_v1(birth,bootstrap) VALUES($1,$2)', [
    birth,
    bootstrap,
  ]);
}
function packRepairLocatorDigests(locators: readonly PublicFilterRepairLocator[], inputLimit: number): Buffer {
  if (locators.length > Math.min(256, inputLimit)) throw new BindingError('owner_unavailable');
  const digests = locators.map((locator) => hash(encode(locator)));
  return Buffer.concat(digests.map((digest) => Buffer.from(digest, 'hex')));
}
function unpackRepairLocatorDigests(value: unknown, inputLimit: number): readonly string[] {
  const packed =
    typeof value === 'string' ? value : value instanceof Uint8Array ? Buffer.from(value).toString('hex') : null;
  if (
    packed === null ||
    packed.length % 64 !== 0 ||
    packed.length / 64 > inputLimit ||
    !/^(?:[0-9a-f]{64})*$/.test(packed)
  )
    throw new BindingError('owner_unavailable');
  return Array.from({ length: packed.length / 64 }, (_, index) => packed.slice(index * 64, (index + 1) * 64));
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export class PublicFilterSourceDefinitionError extends Error {
  constructor(readonly reason: PublicFilterBindingFailure['reason']) {
    super(reason);
  }
}
class BindingError extends PublicFilterSourceDefinitionError {}
class BookWithdrawalRefused extends BindingError {
  constructor(readonly gate: string) {
    super('owner_unavailable');
  }
}

const defaultDefinitionBytes = Number.MAX_SAFE_INTEGER;
function validateDefinitionRead(id: string, routeDigest: string, maxBytes: number) {
  if (!uuid.test(id)) throw new BindingError('definition_missing');
  if (!/^[a-f0-9]{64}$/.test(routeDigest)) throw new TypeError('Invalid Source route digest');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError('Invalid Source definition byte bound');
}

/** Load only an existing immutable read definition. The optional byte cap lets native callers
 * debit a fixed upper bound before the retained capture and dependency keys are read.
 */
export async function readNativePublicFilterSourceDefinition(
  id: string,
  db: CommandTransaction,
  routeDigest: string,
  search: NativeSourceBindingPorts['search'],
  maxBytes = defaultDefinitionBytes,
): Promise<Readonly<{ definition: PublicFilterSourceDefinition; bytes: number }>> {
  validateDefinitionRead(id, routeDigest, maxBytes);
  const row = await nativeSourceQuery(
    db,
    readDefinition,
    {
      read_definition: id,
      max_bytes: maxBytes,
    },
    { name: 'semantic_filter_source_definition_v3' },
  );
  return resolveDefinitionRow(id, row, db, routeDigest, search, maxBytes);
}
async function resolveDefinitionRow(
  id: string,
  row: Awaited<ReturnType<typeof readDefinition.run>>,
  db: CommandTransaction,
  routeDigest: string,
  search: NativeSourceBindingPorts['search'],
  maxBytes: number,
) {
  if (!row) throw new BindingError('definition_missing');
  if (row.route_digest !== routeDigest) throw new BindingError('configuration_changed');
  const bytes = Number(row.definition_bytes);
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > maxBytes) throw new BindingError('binding_mismatch');
  const release =
    (row.base_present ? verifiedBaseReleaseBody(row.release_digest) : undefined) ??
    (await readRelease(db, row.release_digest));
  if (!release || Object.keys(release.types).length === 0) throw new BindingError('definition_missing');
  return { definition: restoreDefinition(id, row, release, search), bytes };
}
type DefinitionRow = Pick<
  NonNullable<Awaited<ReturnType<typeof readDefinition.run>>>,
  'source_id' | 'configuration' | 'owner_epoch' | 'release_digest' | 'capture' | 'dependency_keys'
>;
function restoreDefinition(
  id: string,
  row: DefinitionRow,
  release: PublicFilterProjectionMeaning['release'],
  search: NativeSourceBindingPorts['search'],
  compiled?: Pick<PublicFilterSourceDefinition, 'capture' | 'dependencyKeys'>,
): PublicFilterSourceDefinition {
  let capture: PublicSourceCaptureInput;
  let keys: readonly PublicFilterDependencyKey[];
  const meaning = {
    digest: row.release_digest,
    release,
  };
  try {
    capture = decode<PublicSourceCaptureInput>(row.capture);
    // The retained lookup matched these exact bytes and checked the release.
    // Recompile if the persisted encoding changed the input's representation.
    keys =
      compiled && isDeepStrictEqual(capture, compiled.capture)
        ? compiled.dependencyKeys
        : search.deriveDependencyKeys(meaning, capture);
  } catch {
    throw new BindingError('binding_mismatch');
  }
  if (!isDeepStrictEqual(keys, row.dependency_keys)) throw new BindingError('binding_mismatch');
  return {
    source: {
      id: row.source_id,
      partition: 0,
      epoch: row.owner_epoch,
      configuration: row.configuration,
    },
    readDefinition: id,
    meaning,
    capture,
    dependencyKeys: keys,
  };
}
// Recover only the cut's own definition. Reserve both point reads (5:5 and 4:10)
// even on a miss. A missing definition must not hide a live bootstrap.
function recoverySql() {
  return memoizedValue(recoverySql, () => {
    const definition = correlateSql(readDefinition, {
      read_definition: 'cut.read_definition',
      max_bytes: '$' + (readBootstrap.params.length + 1),
    });
    return `/* semantic.native-keyed:9:15 */
      SELECT cut.*, d.source_id IS NOT NULL AS recovery_definition, d.*
      FROM (${readBootstrap.sql.trim().replace(/;$/, '')}) cut
      LEFT JOIN LATERAL (${definition}) d ON true`;
  });
}
const mixedReconciliation = readFileSync(
  new URL('./public-filter-mixed-reconcile.sql-fragment', import.meta.url),
  'utf8',
);
const assetCoverage = readFileSync(new URL('./public-filter-asset-coverage.sql-fragment', import.meta.url), 'utf8');
// A full asset original has 8 properties and 10 common mixed keys. A self pin checks pending
// once. The visitor checks both pins, the mixed parent inside the shared proof and the chosen
// parent again at INSERT. Reserve all four vectors, including on misses and independent claims.
const assetPendingKeys = 18;
const assetProbeInputs = 32 + assetPendingKeys;
const assetAttachmentInputs = 2 * 32 + 4 * assetPendingKeys;
function assetAttachment() {
  return memoizedValue(assetAttachment, () => bindSqlOperands(assetCoverage, ['$1', '$2', '$3', '$12', '$13']));
}
const mixedPendingOriginal = readFileSync(
  new URL('./public-filter-mixed-pending-original.sql-fragment', import.meta.url),
  'utf8',
);
const retireSplitObservations = readFileSync(
  new URL('./public-filter-source-retire-split.sql', import.meta.url),
  'utf8',
);

function checkDeadline(context: PublicFilterConsumerContext): void {
  if (!Number.isFinite(context.deadline) || context.deadline <= Date.now()) throw new BindingError('deadline');
}
/** Charge native release lookups as well as Source SQL, including failed submissions. */
async function measureSourceQuery<T>(
  cost: BindingCost,
  text: string,
  parameters: readonly unknown[],
  dispatch: () => Promise<T>,
): Promise<T> {
  // Authored native point queries declare their complete keyed relation
  // footprint. Reserve it before submission, including misses, CAS loss
  // and thrown attempts. A joined result is not another native row.
  const native = /^\s*\/\* semantic\.native-keyed:(\d+):(\d+)(?::(\d+))? \*\//.exec(text);
  const writes = native !== null && /^\s*(?:\/\*[\s\S]*?\*\/\s*)*(?:INSERT|UPDATE|DELETE)\b/.test(text);
  cost.statements++;
  cost.inputKeys += native ? Number(native[2]) : parameters.length;
  cost.bytes += Buffer.byteLength(text) + taggedDataBytes(parameters, 'value', true);
  if (native) {
    cost.rows += Number(native[1]);
    cost.dependencyPoints += Number(native[1]);
    cost.resultWrites += native[3] === undefined ? Number(writes) : Number(native[3]);
  }
  const result = await dispatch();
  const { rowCount, rows } = result as QueryResult;
  if (!native) {
    cost.rows += rowCount ?? 0;
    cost.dependencyPoints += rowCount ?? 0;
  }
  cost.bytes += taggedDataBytes(rows, 'value', true);
  if (!native && /\b(INSERT|UPDATE|DELETE)\b/.test(text)) cost.resultWrites += rowCount ?? 0;
  return result;
}

function measuredQueries<T>(cost: BindingCost, body: () => Promise<T>): Promise<T> {
  return withQueryAccounting(
    {
      query: (text, parameters, dispatch) => measureSourceQuery(cost, text, parameters, dispatch),
      connection: (dispatch) => dispatch(),
    },
    body,
  );
}
/** Shared constructor validation; routing is the existing native routeKey, never a callback. */
function validatePublicFilterBindingConfiguration(pool: Pool, routing: Uint8Array, access: Access): void {
  if (!pool || typeof pool.connect !== 'function' || typeof pool.query !== 'function')
    throw new TypeError('A native pool is required');
  if (!(routing instanceof Uint8Array) || routing.byteLength < 32)
    throw new TypeError('Route key must contain at least 32 bytes');
  if (!access || typeof access.authorize !== 'function' || typeof access.authenticate !== 'function')
    throw new TypeError('A native Access instance is required');
}

/** Native Source-owned registration; the origin association only locates the constructor configuration. */
export function createNativePublicFilterSourceBinding(
  pool: Pool,
  routing: Uint8Array,
  access: Access,
  ports: NativeSourceBindingPorts,
): PublicFilterSourceBootstrapBinding {
  validatePublicFilterBindingConfiguration(pool, routing, access);
  const nativeRouting = new Uint8Array(routing);
  const routeDigest = hash(nativeRouting);
  const fail = (
    reason: PublicFilterBindingFailure['reason'],
    cost: PublicFilterCost = publicFilterBindingCost(),
  ): PublicFilterBindingFailure => ({
    status: ['source_missing', 'definition_missing', 'identity_pending'].includes(reason) ? 'unready' : 'unavailable',
    reason,
    cost,
  });
  async function run<T>(
    context: PublicFilterConsumerContext,
    work: (cost: BindingCost, db: Pool) => Promise<T>,
  ): Promise<T | PublicFilterBindingFailure> {
    const cost = publicFilterBindingCost();
    const deadline = context.deadline;
    try {
      checkDeadline({ deadline });
      const result = await withRequestDeadline(deadline, () => measuredQueries(cost, () => work(cost, pool)));
      checkDeadline({ deadline });
      return result;
    } catch (error) {
      if (error instanceof BookWithdrawalRefused) return { ...fail(error.reason, cost), withdrawalGate: error.gate };
      if (error instanceof BindingError) return fail(error.reason, cost);
      if (error instanceof TypeError || error instanceof RangeError) return fail('binding_mismatch', cost);
      const reason = ports.access.classifyUnavailability(error);
      if (reason !== undefined || (error instanceof ProblemError && error.code === 'dependency_unavailable'))
        return fail(Date.now() >= deadline ? 'deadline' : 'owner_unavailable', cost);
      throw error;
    }
  }
  async function loadDefinition(id: string, db: CommandTransaction): Promise<PublicFilterSourceDefinition> {
    return (await readNativePublicFilterSourceDefinition(id, db, routeDigest, ports.search)).definition;
  }
  const readers = new Map<string, PublicFilterSource>();
  // Only immutable definitions just resolved by this binding can be handed on
  // to its original preparation. Registration and the native epoch are checked there.
  const resolvedDefinitions = new WeakSet<PublicFilterSourceDefinition>();
  let namedBookDefinition:
    | {
        capture: string;
        registeredDefinition: string;
        definition: PublicFilterSourceDefinition;
        retained: SourceBindingRetainedDefinition;
      }
    | undefined;
  const sourceReader = (definition: PublicFilterSourceDefinition) =>
    readers.get(definition.source.id) ??
    ports.sourceFactory({
      pool,
      routeKey: new Uint8Array(nativeRouting),
      access,
      clock: systemClock,
    });
  function nativeId(locator: string): string {
    if (typeof locator !== 'string' || !locator.startsWith('0:') || !uuid.test(locator.slice(2)))
      throw new BindingError('observation_lost');
    return locator.slice(2);
  }
  function requireSameDefinition(own: PublicFilterSourceDefinition, retained: SourceBindingRetainedDefinition): void {
    if (
      !hasPublicFilterMeaningShape(own.meaning) ||
      !hasPublicFilterMeaningShape(retained.meaning) ||
      encode(own.source) !== encode(retained.source) ||
      own.readDefinition !== retained.readDefinition ||
      own.meaning.digest !== retained.meaning.digest ||
      encode(own.capture) !== encode(retained.capture) ||
      encode(own.dependencyKeys) !== encode(retained.dependencyKeys)
    )
      throw new BindingError('binding_mismatch');
    if ('authority' in retained.meaning.release) {
      if (
        retained.meaning.release.authority !== 'semantic.readRelease' ||
        retained.meaning.release.digest !== own.meaning.digest
      )
        throw new BindingError('binding_mismatch');
    } else if (!isDeepStrictEqual(own.meaning.release, retained.meaning.release))
      throw new BindingError('binding_mismatch');
  }
  function verifyNamedBookDefinition(
    row: DefinitionRow & { read_definition: string; registered_definition: string },
    release: PublicFilterProjectionMeaning['release'],
  ) {
    const previous = namedBookDefinition;
    const prior = previous?.definition;
    // An attachment has re-observed the current publication. Only reuse immutable
    // verification against the exact Source and registration data it returned.
    if (
      previous &&
      prior &&
      prior.readDefinition === row.read_definition &&
      prior.source.id === row.source_id &&
      prior.source.configuration === row.configuration &&
      prior.source.epoch === row.owner_epoch &&
      prior.meaning.digest === row.release_digest &&
      prior.meaning.release === release &&
      previous.capture === row.capture &&
      previous.registeredDefinition === row.registered_definition &&
      isDeepStrictEqual(prior.dependencyKeys, row.dependency_keys)
    )
      return previous;
    const definition = restoreDefinition(row.read_definition, row, release, ports.search);
    const retained = ports.search.decodeState<{ digest: string; data: SourceBindingRetainedDefinition }>(
      row.registered_definition,
    );
    if (retained.digest !== hash(ports.search.encodeState(retained.data))) throw new BindingError('binding_mismatch');
    requireSameDefinition(definition, retained.data);
    freeze(definition);
    freeze(retained.data);
    resolvedDefinitions.add(definition);
    namedBookDefinition = {
      capture: row.capture,
      registeredDefinition: row.registered_definition,
      definition,
      retained: retained.data,
    };
    return namedBookDefinition;
  }
  async function qualifyRankedBookOpen(
    db: CommandTransaction,
    cost: BindingCost,
    registration: string,
    id: string,
    consumer: PublicFilterConsumer,
    work: string | undefined,
    scoped: boolean,
    demand?: string,
  ) {
    const {
      rows: [owner],
    } = await db.query<RankedBookPitOwner | { consumer: null; cut: null }>({
      ...(demand ? analyzedBookPitClaim : scoped ? openScopedBookPitClaim : openRankedBookPitClaim),
      values: [
        registration,
        id,
        encode(consumer),
        Date.now(),
        ports.search.encodeConsumer(consumer),
        consumer.incarnation,
        work ?? null,
        ...(demand ? [demand] : []),
      ],
    });
    if (!owner) return { unopened: false as const };
    if (owner.consumer === null) return { unopened: false as const, rankPending: true as const };
    if (scoped && owner.cut.scope !== true) {
      cost.inputKeys -= DISCOVERY_BOOK_RANK_SCOPED_KEYS;
      cost.dependencyPoints -= DISCOVERY_BOOK_RANK_SCOPED_KEYS;
      cost.rows -= DISCOVERY_BOOK_RANK_SCOPED_KEYS;
    }
    return { unopened: true as const, rankedOwner: owner };
  }
  function bookPopulationKey(
    publication: string,
    generation: string,
    epoch: number,
    withdrawals: string | null,
    definition: PublicFilterSourceDefinition,
  ) {
    return JSON.stringify([publication, generation, epoch, withdrawals, definition.dependencyKeys]);
  }
  type BootstrapRow = NonNullable<Awaited<ReturnType<typeof readBootstrap.run>>>;
  type CutWitness = Pick<
    BootstrapRow,
    | 'read_definition'
    | 'consumer'
    | 'snapshot_kind'
    | 'owner_epoch'
    | 'state'
    | 'queried'
    | 'coverage_publication'
    | 'coverage_generation'
    | 'withdrawal_digest'
  > & { book_request_capture?: string | null };
  async function loadBootstrap(
    locator: string,
    db: CommandTransaction,
    knownDefinition?: PublicFilterSourceDefinition,
  ) {
    const row = await nativeSourceQuery(
      db,
      readBootstrap,
      { bootstrap: nativeId(locator) },
      { name: 'semantic_filter_bootstrap_v2' },
    );
    if (!row) throw new BindingError('observation_lost');
    const definition = knownDefinition ?? (await loadDefinition(row.read_definition, db));
    return materializeBootstrap(locator, row, definition);
  }
  async function recoverBootstrap(locator: string, db: CommandTransaction) {
    const values = nativeQueryValues(readBootstrap, { bootstrap: nativeId(locator) });
    const { fields, rows } = await db.query<(string | null)[]>({
      name: 'semantic_filter_recovery_v2',
      text: recoverySql(),
      values: [...values, defaultDefinitionBytes],
      rowMode: 'array',
      types: { getTypeParser: () => (value: string) => value },
    });
    const [raw] = rows;
    if (!raw) throw new BindingError('observation_lost');
    // Both projections include owner_epoch. Keep their native order and codecs
    // without baking either projection's width into the other reader.
    const boundary = fields.findIndex(({ name }) => name === 'recovery_definition');
    if (rows.length !== 1 || boundary < 1) throw new BindingError('binding_mismatch');
    const row = readBootstrap['~standard'].query.decode([raw.slice(0, boundary)]);
    if (!row) throw new BindingError('observation_lost');
    validateDefinitionRead(row.read_definition, routeDigest, defaultDefinitionBytes);
    const present = raw[boundary];
    if (present !== 't' && present !== 'f') throw new BindingError('binding_mismatch');
    const source = readDefinition['~standard'].query.decode(present === 't' ? [raw.slice(boundary + 1)] : []);
    const { definition } = await resolveDefinitionRow(
      row.read_definition,
      source,
      db,
      routeDigest,
      ports.search,
      defaultDefinitionBytes,
    );
    return materializeBootstrap(locator, row, definition);
  }
  function materializeBootstrap<T extends CutWitness>(
    locator: string,
    row: T,
    definition: PublicFilterSourceDefinition,
  ) {
    if (definition.readDefinition !== row.read_definition) throw new BindingError('binding_mismatch');
    if (row.owner_epoch !== definition.source.epoch) throw new BindingError('configuration_changed');
    if (row.snapshot_kind !== 'pit' && row.snapshot_kind !== 'prepared') throw new BindingError('binding_mismatch');
    const encoded = row.book_request_capture;
    const capture =
      encoded === undefined || encoded === null ? undefined : decode<DiscoveryConsumerCaptureInput>(encoded);
    if (
      capture !== undefined &&
      (capture.representation !== 'discovery-v1' ||
        capture.sort !== 'relevance' ||
        row.snapshot_kind !== 'pit' ||
        row.coverage_publication === null ||
        row.withdrawal_digest !== null)
    )
      throw new BindingError('binding_mismatch');
    const bootstrap: PublicSourceBootstrap = {
      id: locator,
      ...(capture !== undefined && { bookRequest: { capture, encoded: encoded! } }),
      definition,
      consumer: decode<PublicFilterConsumer>(row.consumer),
      snapshot: row.snapshot_kind,
      covered: { observation: locator },
      ...(row.coverage_publication ? { coveragePublication: row.coverage_publication } : {}),
      ...(row.coverage_publication &&
      row.coverage_generation !== null &&
      row.snapshot_kind === 'pit' &&
      'bookTypeList' in definition.capture &&
      definition.capture.bookTypeList === true
        ? {
            bookPopulation: bookPopulationKey(
              row.coverage_publication,
              row.coverage_generation,
              row.owner_epoch,
              row.withdrawal_digest,
              definition,
            ),
          }
        : {}),
    };
    return { row, definition, bootstrap };
  }
  // One continuation of this exact recovery can reuse its immutable definition and
  // starting cursor. Adoption still locks and compares the live native frontier.
  const pendingCuts = new WeakMap<
    PublicSourceBootstrapRecovery,
    {
      deadline: number;
      cut: Awaited<ReturnType<typeof loadBootstrap>>;
    }
  >();
  function requirePopulationBaseline(row: NonNullable<Awaited<ReturnType<typeof readBootstrap.run>>>) {
    if (
      row.account_after !== 4096 ||
      row.coverage_after !== 4096 ||
      !row.coverage_sealed ||
      row.coverage_generation === null ||
      row.coverage_root === null
    )
      throw new BindingError('owner_unavailable');
  }
  async function requireServingCoverage(cut: Awaited<ReturnType<typeof loadBootstrap>>, db: Pool) {
    const publication = cut.row.coverage_publication;
    if (!publication) return requirePopulationBaseline(cut.row);
    const consumer = cut.bootstrap.consumer;
    const mixed = 'representation' in cut.definition.capture;
    const supplement = mixed ? 0 : cataloguePropertyProofPoints(cut.definition.dependencyKeys);
    const withdrawals = mixed && cut.row.withdrawal_digest !== null;
    const points = withdrawals ? DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS + 1 : 0;
    const coverage = mixed
      ? 'semantic.public_filter_mixed_coverage($1,$2,$3,$4,$5::text)'
      : 'semantic.public_filter_published_coverage($1,$2,$3,$4,$5::text[])';
    // Reuse only the PostgreSQL plan. Each execution checks the current publication and cut.
    const current = await db.query({
      name: withdrawals
        ? 'semantic_serving_discovery_book_withdrawals_v4'
        : mixed
          ? 'semantic_serving_mixed_coverage_v1'
          : supplement
            ? `semantic_serving_property_coverage_v1_${supplement}`
            : 'semantic_serving_published_coverage_v1',
      text: withdrawals
        ? `/* semantic.native-keyed:${points}:${points} */\n${currentDiscoveryBookCoverage}`
        : `/* semantic.native-keyed:${15 + supplement}:${20 + supplement} */
       SELECT 1 FROM ${coverage}
       WHERE generation >= $6::bigint`,
      values: [
        consumer.physicalTarget,
        consumer.incarnation,
        cut.definition.readDefinition,
        publication,
        mixed ? ports.search.encodeConsumer(consumer) : [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
        cut.row.coverage_generation,
        ...(withdrawals ? [cut.row.bootstrap] : []),
      ],
    });
    if (current.rowCount !== 1) throw new BindingError('owner_unavailable');
  }
  type Joined = Extract<Awaited<ReturnType<PublicFilterSourceBinding['join']>>, { status: 'joined' }>;
  type RepairState = {
    owner?: 'semantic' | 'accounts';
    heldBirth?: string;
    /** Inventory and command closure advance together on new held executions. */
    heldPageStart?: number;
    detailedHeldScan?: true;
    partition: number;
    after: { route: number; id: string } | null;
    subject: string | null;
    phase: 'scan' | 'advance' | 'project' | 'account' | 'window' | 'bridge';
    advance: string;
    version: bigint | null;
    epoch: number | null;
    projection: PublicFilterProjectionFrontier | null;
    bridge?: PublicFilterCreationWindow;
    /** Return to the exact captured event successor after its actual owner repair. */
    resumeBridge?: PublicFilterCreationWindow;
    /** Highest retained position the Subject projection and native writer must cover. */
    bridgeThrough?: bigint;
    /** This original traversal includes both local and foreign claim intents. */
    claimInputs?: true;
    /** Release a claim home before repairing its independently routed Account. */
    resumeAccountScan?: {
      partition: number;
      epoch: number;
      after: { route: number; id: string };
    };
  };
  type RepairRecord = {
    input: RepairState;
    next: RepairState;
    output: {
      digest: string;
      source: PublicFilterProjectionObservation;
      frontier: PublicFilterProjectionFrontier;
      /** Original native command position when this step also advances the Subject. */
      advancedVersion?: bigint;
      request: {
        inputLimit: number;
        frontier: PublicFilterProjectionFrontier | null;
      };
    } | null;
    account?: AccountDiscoveryRepairObservation;
    scan?: Readonly<{
      kind: 'semantic' | 'accounts';
      homes: number;
      digest: string;
      heldHead?: string;
      heldHeads?: readonly string[];
      emptyBooks?: number;
    }>;
    bridgeEvents?: Readonly<{ count: number; digest: string } | { envelopes: string }>;
    windowBatch?: Readonly<{
      from: number;
      count: number;
      examined: number;
      digest: string;
      packed: string;
      originalCuts?: true;
      commandEnds?: string;
      through?: readonly string[];
    }>;
  };
  type Projection = Extract<PublicFilterProjectionPage, { status: 'progress' | 'complete' }>;
  function projectionDigest(page: Projection): string {
    return hash(
      encode({
        status: page.status,
        source: page.source,
        records: page.records,
        repairLocators: page.repairLocators,
        frontier: page.frontier,
        heads: page.status === 'complete' ? page.requiredHeads : undefined,
      }),
    );
  }
  const repairHomeBatchLimit = 128;
  const preparationInputLimit = 1000;
  async function scanSemanticHomes(
    bootstrap: string,
    context: PublicFilterConsumerContext,
    state: RepairState,
    inputLimit: number,
    db: Pool,
    cost: BindingCost,
    mixed: boolean,
    retained?: RepairRecord,
    compactSubjectCuts = false,
    bookRelease?: string,
  ): Promise<
    Readonly<{
      next: RepairState;
      receipt: NonNullable<RepairRecord['scan']>;
      windowBatch?: RepairRecord['windowBatch'];
    }>
  > {
    if (
      state.phase !== 'scan' ||
      state.owner === 'accounts' ||
      state.partition < 0 ||
      state.partition >= 4096 ||
      state.subject !== null ||
      state.projection !== null
    )
      throw new BindingError('binding_mismatch');
    const { detailedHeldScan, ...cursor } = state;
    if (detailedHeldScan) state = cursor;
    const requestDetailedScan = () => ({
      next: { ...state, detailedHeldScan: true as const },
      receipt: {
        kind: 'semantic' as const,
        homes: 0,
        digest: hash(encode({ input: state, inputLimit, detailedHeldScan: true })),
      },
    });
    if (
      !detailedHeldScan &&
      state.heldBirth !== undefined &&
      state.partition === state.heldPageStart &&
      state.after === null &&
      state.partition % heldRepairHomes === 0 &&
      (retained ? retained.windowBatch?.originalCuts === true || retained.next.detailedHeldScan : compactSubjectCuts)
    ) {
      // A declined funded attempt advances no cursor and closes no window.
      // Its successor can use the full ordinary offer even after a lost reply.
      if (retained?.next.detailedHeldScan) return requestDetailedScan();
      const before = cost.inputKeys;
      const interval = { bootstrap, birth: state.heldBirth, start: state.partition };
      const saved = retained?.windowBatch;
      const commands =
        !saved || saved.commandEnds !== undefined
          ? await readHeldCommandRange(
              db,
              interval,
              context.deadline,
              cost,
              saved && { count: saved.count, commandEnds: saved.commandEnds! },
            )
          : undefined;
      const pages = commands?.digests ?? (await readHeldQuietRange(db, { ...interval, retainedHomes: saved!.count }));
      if (pages.length) {
        const homes = pages.length * heldRepairHomes;
        const end = state.partition + homes;
        const digest = hash(
          encode({
            input: state,
            inputLimit,
            pages,
            ...(commands && { commandEnds: commands.commandEnds, envelopes: commands.envelopes }),
          }),
        );
        return {
          next: {
            ...state,
            owner: 'semantic',
            partition: end,
            heldPageStart: end === 4096 ? end - heldRepairHomes : end,
            phase: end === 4096 ? 'window' : 'scan',
          },
          receipt: { kind: 'semantic', homes, digest },
          windowBatch: {
            from: state.partition,
            count: homes,
            examined: homes,
            digest,
            originalCuts: true,
            packed: '',
            ...(commands && { commandEnds: commands.commandEnds }),
          },
        };
      }
      if (!retained && cost.inputKeys - before > 8) return requestDetailedScan();
    }
    const pageEnd = state.heldPageStart === undefined ? 4096 : state.heldPageStart + heldRepairHomes;
    const limit = Math.min(inputLimit, repairHomeBatchLimit, pageEnd - state.partition);
    let heldHead: string | undefined;
    let heldHeads: readonly string[] | undefined;
    let windowBatch: RepairRecord['windowBatch'];
    async function scan() {
      if (state.heldBirth !== undefined) {
        if (!retained || retained.scan?.heldHeads) {
          const birth = state.heldBirth;
          const read = (client: Pick<PoolClient, 'query'>) =>
            readHeldRepairHomes(
              client,
              {
                bootstrap,
                birth,
                partition: state.partition,
                after: state.after,
                limit: Math.min(limit, heldRepairHomes),
                inventory: true,
              },
              context,
              retained?.scan?.heldHeads
                ? {
                    heads: retained.scan.heldHeads,
                    key: retained.next.subject === null ? null : retained.next.after,
                  }
                : undefined,
              cost,
            );
          // The committed physical inventory already precedes this repair. When the
          // fresh ordered seek is empty, its snapshot can also compare the finite
          // command groups from the held cut. Any relevant or incomplete group
          // leaves the remaining homes to the ordinary creation bridge.
          const compact =
            state.partition === state.heldPageStart &&
            !state.after &&
            (!retained || retained.windowBatch !== undefined);
          const page = compact
            ? await withReadTransaction(
                db,
                async (client) => {
                  const homes = await read(client);
                  if (homes.at(-1)?.id || state.partition + homes.length !== pageEnd) return homes;
                  const candidates = retained?.windowBatch ? homes.slice(0, retained.windowBatch.count) : homes;
                  const quiet = await readHeldQuietCommands(client, candidates, Math.min(96, inputLimit), cost);
                  const count = candidates.findIndex((home) => !quiet.has(home.partition));
                  const closed = count < 0 ? candidates : candidates.slice(0, count);
                  if (closed.length) {
                    windowBatch = {
                      from: state.partition,
                      count: closed.length,
                      examined: closed.length,
                      packed: packClosedCreationWindows(
                        closed.map((h) => ({
                          partition: h.partition,
                          epoch: h.epoch,
                          receipt: h.receipt,
                          base: BigInt(h.base),
                          through: BigInt(h.head),
                          position: BigInt(h.base) + 1n,
                          sequence: 0,
                          eventCount: null,
                        })),
                      ),
                      through: closed.map((h) => h.head),
                      digest: hash(
                        encode({
                          input: state,
                          inputLimit,
                          closed,
                          commands: closed.map((h) => quiet.get(h.partition)),
                        }),
                      ),
                    };
                  }
                  return homes;
                },
                context.deadline,
              )
            : await read(db);
          heldHeads = page.map((row) => row.head);
          return page.map((row) => ({
            partition_no: row.partition,
            epoch: row.epoch,
            write_state: 'active',
            route: row.route,
            subject_id: row.id,
            receipt: row.receipt,
          }));
        }
        const saved = retained?.scan?.heldHead;
        if (retained && !saved) throw new BindingError('binding_mismatch');
        const original = await readHeldSubjectOriginals(
          db,
          {
            bootstrap,
            birth: state.heldBirth,
            partition: state.partition,
            after: state.after,
            inputLimit: 1,
          },
          context,
          retained && saved
            ? {
                key: retained.next.subject === null ? null : retained.next.after,
                commandHead: saved,
              }
            : undefined,
        );
        heldHead = saved ?? original.commandHead;
        const key = original.originals[0];
        return [
          {
            partition_no: state.partition,
            epoch: original.epoch,
            write_state: 'active',
            route: key?.route ?? null,
            subject_id: key?.id ?? null,
            receipt: original.receipt,
          },
        ];
      }
      // Reserve the full home span before dispatch. Only the prefix up to the
      // first key participates in the receipt.
      cost.inputKeys += limit;
      const rows = await nativeSourceQuery(db, repairSourceScan, {
        partition_no: state.partition,
        through: state.partition + limit - 1,
        after_route: state.after?.route ?? state.partition * 16,
        after_id: state.after?.id ?? '00000000-0000-0000-0000-000000000000',
      });
      if (rows.length < 1 || rows.length > limit) throw new BindingError('binding_mismatch');
      cost.inputKeys -= limit - rows.length;
      if (
        mixed &&
        rows.at(-1)!.subject_id !== null &&
        retained?.scan?.kind === 'semantic' &&
        retained.scan.homes === limit &&
        retained.scan.emptyBooks === undefined &&
        !retained.windowBatch &&
        retained.output === null &&
        retained.next.phase === 'scan' &&
        retained.next.partition === state.partition + limit &&
        subjectHomeScan(state) &&
        state.after === null &&
        state.epoch === null
      ) {
        // A creation between the scan and independent verification belongs to
        // the pinned outbox window. Recover only a full originally empty span.
        // Rebuild its ordered owner rows and check the original digest as usual.
        checkDeadline(context);
        const lookahead = 17;
        const probes = lookahead * 6; // Subject, enrollment, checkpoint, birth, event and event successor.
        cost.inputKeys += limit + probes;
        cost.rows += probes;
        cost.dependencyPoints += probes;
        const original = await nativeSourceQuery(db, replayEmptyHomes, {
          bootstrap,
          consumer: publicFilterCreationConsumer(bootstrap),
          partition_no: state.partition,
          through: state.partition + limit - 1,
          lookahead,
        });
        if (original.length !== limit) throw new BindingError('binding_mismatch');
        return original;
      }
      return rows;
    }
    const rows = await scan();
    for (const [index, row] of rows.entries()) {
      if (row.partition_no !== state.partition + index) throw new BindingError('binding_mismatch');
      if (row.epoch === null || row.write_state !== 'active') throw new BindingError('owner_unavailable');
      if (index === 0 && state.epoch !== null && state.epoch !== row.epoch)
        throw new BindingError('configuration_changed');
      if ((row.subject_id === null) !== (row.route === null)) throw new BindingError('binding_mismatch');
      if (index < rows.length - 1 && row.subject_id !== null) throw new BindingError('binding_mismatch');
    }
    const last = rows.at(-1)!;
    let next: RepairState;
    if (last.subject_id !== null) {
      if (
        last.route === null ||
        routeOf(last.subject_id) !== last.route ||
        partitionOf(last.route) !== last.partition_no
      )
        throw new BindingError('binding_mismatch');
      // A ready original with no active selections produces no filter projection
      // records or writer locators. Prove the complete ordered prefix, including
      // the underlying selection state and identity cut, before grouping it.
      if (
        bookRelease &&
        inputLimit >= 64 &&
        state.heldBirth === undefined &&
        subjectHomeScan(state) &&
        (!retained || retained.scan?.emptyBooks)
      ) {
        checkDeadline(context);
        const owner = { bootstrap, partition_no: last.partition_no, epoch: last.epoch };
        const maximum = Math.min(inputLimit, repairHomeBatchLimit);
        const take = retained?.scan?.emptyBooks ?? maximum;
        if (!Number.isInteger(take) || take < 1 || take > maximum) throw new BindingError('binding_mismatch');
        // The SQL span must contain this exact first key and excludes every
        // version-8 UUID. Always replay the full query for a retained proof.
        const observed =
          !retained && last.subject_id[14] === '8'
            ? []
            : await nativeSourceQuery(db, unselectedBooks, {
                ...owner,
                route: last.route,
                subject_id: last.subject_id,
                digest: bookRelease,
                take,
              });
        cost.candidates += observed.length;
        // Stop before the first key that needs its own projection. A verifier
        // reopens the shorter prefix with that same key as its lookahead.
        const stop = observed.findIndex((row) => !row.eligible);
        const books = stop < 0 ? observed : observed.slice(0, stop);
        const first = books[0];
        const end = books.at(-1);
        if (
          first &&
          end &&
          first.id === last.subject_id &&
          first.receipt &&
          observed.length <= take &&
          books.every((b) => b.id && routeOf(b.id) === b.route)
        ) {
          const missing = books.filter((b) => b.missing);
          if (missing.length) {
            // A lost initial reply can reuse existing baselines. A verifier
            // never creates or repairs evidence for a retained page.
            if (retained) throw new BindingError('configuration_changed');
            checkDeadline(context);
            const { inserted } = await nativeSourceQuery(db, unselectedBaselines, {
              ...owner,
              receipt: first.receipt,
              privacy: first.privacy,
              command: first.command,
              routes: missing.map((b) => b.route),
              ids: missing.map((b) => b.id),
            });
            if (inserted !== missing.length) throw new BindingError('configuration_changed');
          }
          const emptyBooks = books.length;
          const more = stop >= 0 || end.more;
          return {
            next: {
              ...state,
              partition: last.partition_no + (more ? 0 : 1),
              epoch: more ? last.epoch : null,
              after: more ? { route: end.route, id: end.id } : null,
            },
            receipt: {
              kind: 'semantic',
              homes: rows.length,
              emptyBooks,
              digest: hash(
                encode({
                  input: state,
                  inputLimit,
                  rows,
                  release: bookRelease,
                  receipt: first.receipt,
                  privacy: first.privacy,
                  keys: books.map((b) =>
                    b.build ? [b.route, b.id, b.build, b.generation, b.source_position] : [b.route, b.id],
                  ),
                  more,
                }),
              ),
            },
          };
        }
        if (retained) throw new BindingError('configuration_changed');
      }
      cost.candidates++;
      next = {
        ...state,
        partition: last.partition_no,
        epoch: last.epoch,
        subject: last.subject_id,
        after: { route: last.route, id: last.subject_id },
        phase: 'advance',
        advance: retained?.next.advance ?? randomUUID(),
        version: null,
        projection: null,
      };
    } else {
      next = {
        ...state,
        partition: state.partition + rows.length,
        after: null,
        epoch: null,
      };
    }
    if (state.heldPageStart !== undefined && next.phase === 'scan' && next.partition === pageEnd) {
      const through = state.heldPageStart + (windowBatch?.count ?? 0);
      next =
        through === pageEnd && pageEnd < 4096
          ? { ...next, owner: 'semantic', heldPageStart: pageEnd }
          : { ...next, partition: through, owner: 'semantic', phase: 'window' };
    }
    return {
      next,
      windowBatch,
      receipt: {
        kind: 'semantic',
        homes: rows.length,
        digest: hash(
          encode({
            input: state,
            inputLimit,
            rows,
            ...(heldHead !== undefined && { heldHead }),
            ...(heldHeads && { heldHeads }),
          }),
        ),
        ...(heldHead !== undefined && { heldHead }),
        ...(heldHeads && { heldHeads }),
      },
    };
  }
  function packClosedCreationWindows(windows: readonly PublicFilterCreationWindow[]): string {
    const output = Buffer.alloc(windows.length * 44);
    for (const [index, window] of windows.entries()) {
      if (
        window.position !== window.base + 1n ||
        window.through < window.base ||
        window.sequence !== 0 ||
        window.eventCount !== null ||
        !/^[0-9a-f]{64}$/.test(window.receipt)
      )
        throw new BindingError('binding_mismatch');
      const offset = index * 44;
      output.writeUInt32BE(window.epoch, offset);
      output.writeBigUInt64BE(window.base, offset + 4);
      Buffer.from(window.receipt, 'hex').copy(output, offset + 12);
    }
    return output.toString('base64');
  }
  function creationWindowFromBatch(
    batch: NonNullable<RepairRecord['windowBatch']>,
    home: number,
  ): PublicFilterCreationWindow | null {
    if (
      !Number.isInteger(batch.from) ||
      batch.from < 0 ||
      batch.from >= 4096 ||
      !Number.isInteger(batch.count) ||
      batch.count < 0 ||
      batch.count > batch.examined ||
      batch.count > repairHomeBatchLimit ||
      !Number.isInteger(batch.examined) ||
      batch.examined < 1 ||
      batch.examined > repairHomeBatchLimit ||
      batch.from + batch.count > 4096 ||
      batch.from + batch.examined > 4096 ||
      (batch.through !== undefined && (batch.through.length !== batch.count || batch.count !== batch.examined)) ||
      !/^[0-9a-f]{64}$/.test(batch.digest)
    )
      throw new BindingError('binding_mismatch');
    const packed = Buffer.from(batch.packed, 'base64');
    if (packed.length !== batch.count * 44 || packed.toString('base64') !== batch.packed)
      throw new BindingError('binding_mismatch');
    const offset = home - batch.from;
    if (offset < 0 || offset >= batch.count) return null;
    const start = offset * 44;
    const epoch = packed.readUInt32BE(start);
    const base = packed.readBigUInt64BE(start + 4);
    const receipt = packed.subarray(start + 12, start + 44).toString('hex');
    const through = batch.through === undefined ? base : BigInt(batch.through[offset]!);
    if (epoch < 1 || through < base || !/^[0-9a-f]{64}$/.test(receipt)) throw new BindingError('binding_mismatch');
    return {
      partition: home,
      epoch,
      receipt,
      base,
      through,
      position: base + 1n,
      sequence: 0,
      eventCount: null,
    };
  }
  function resumeCreationBridge(state: RepairState): RepairState {
    const window = state.resumeBridge;
    if (!window) throw new BindingError('binding_mismatch');
    const { resumeBridge: _resume, bridgeThrough: _through, ...rest } = state;
    return {
      ...rest,
      owner: 'semantic',
      partition: window.partition,
      epoch: window.epoch,
      subject: null,
      after: null,
      phase: 'bridge',
      version: null,
      projection: null,
      bridge: window,
    };
  }
  function resumeAccountScan(state: RepairState): RepairState {
    const scan = state.resumeAccountScan;
    if (!scan || state.resumeBridge) throw new BindingError('binding_mismatch');
    const { resumeAccountScan: _resume, ...rest } = state;
    return {
      ...rest,
      owner: 'accounts',
      partition: scan.partition,
      epoch: scan.epoch,
      after: scan.after,
      subject: null,
      phase: 'scan',
      version: null,
      projection: null,
    };
  }
  function closedCreationBridge(record: RepairRecord) {
    const { input, next, bridgeEvents } = record;
    if (
      input.phase !== 'bridge' ||
      !input.bridge ||
      next.phase !== 'window' ||
      next.partition !== input.bridge.partition + 1 ||
      (input.bridge.position <= input.bridge.through && !bridgeEvents)
    )
      return undefined;
    return input.bridge;
  }
  async function advanceCreationBridge(
    bootstrap: string,
    state: RepairState,
    db: Pool,
    context: PublicFilterConsumerContext,
    accounts: boolean,
    cost: BindingCost,
    options: Readonly<{
      inputLimit: number;
      batch: boolean;
      subjectRange: boolean;
      retained?: Pick<RepairRecord, 'next' | 'bridgeEvents'>;
    }>,
  ): Promise<Readonly<{ next: RepairState; receipt?: RepairRecord['bridgeEvents'] }>> {
    const { inputLimit, batch, retained } = options;
    if (state.resumeBridge || state.bridgeThrough !== undefined || state.subject !== null || state.projection !== null)
      throw new BindingError('binding_mismatch');
    if (state.phase === 'window') {
      // Query accounting charges the projected row. The original enrollment, native
      // owner and retention checkpoint are three separately keyed inputs.
      cost.rows += 2;
      cost.dependencyPoints += 2;
      cost.inputKeys++;
      const window = await readPublicFilterCreationWindow(
        db,
        { bootstrap: nativeId(bootstrap), partition: state.partition, heldBirth: state.heldBirth },
        context,
        retained?.next.bridge,
      );
      return { next: { ...state, epoch: window.epoch, phase: 'bridge', bridge: window } };
    }
    const window = state.bridge;
    if (state.phase !== 'bridge' || !window || state.epoch !== window.epoch || state.heldBirth !== window.heldBirth)
      throw new BindingError('binding_mismatch');
    // A verified window batch retains its range start in the successor. Only
    // the first advance may still have that cursor instead of the open home.
    const home = window.partition;
    if (
      state.partition !== home &&
      (state.partition > home ||
        home - state.partition >= repairHomeBatchLimit ||
        window.position !== window.base + 1n ||
        window.position > window.through ||
        window.sequence !== 0)
    )
      throw new BindingError('binding_mismatch');
    const exhausted = window.position > window.through;
    const input = { bootstrap: nativeId(bootstrap), window };
    const original = retained?.bridgeEvents;
    const subjectRange = retained ? original !== undefined && 'envelopes' in original : options.subjectRange;
    if (subjectRange && !options.subjectRange) throw new BindingError('binding_mismatch');
    const retainedCount = original && 'count' in original ? original.count : undefined;
    let bridgeThrough: bigint | undefined;
    let receipt: RepairRecord['bridgeEvents'];
    let result: Awaited<ReturnType<typeof readPublicFilterCreationEvent>>;
    if (!exhausted && (retained ? retained.bridgeEvents !== undefined : batch)) {
      const range = await readPublicFilterCreationEvents(
        db,
        { ...input, accounts, inputLimit, subjectRange, ...(retainedCount === undefined ? {} : { retainedCount }) },
        context,
        cost,
      );
      result = range;
      if (range.packed !== undefined) {
        receipt = { envelopes: range.packed };
        bridgeThrough = BigInt(range.envelopes.at(-1)!.position);
      } else receipt = { count: range.envelopes.length, digest: hash(encode(range.envelopes)) };
    } else {
      // Retained single-event steps replay the exact old read. Closing an
      // exhausted window still revalidates the three original binding rows.
      const extraRows = exhausted ? 2 : 3;
      cost.rows += extraRows;
      cost.dependencyPoints += extraRows;
      cost.inputKeys++;
      result = await readPublicFilterCreationEvent(db, input, context);
    }
    const event = result.event;
    const action = event === null ? null : publicFilterCreationAction(event.type, accounts);
    // A replay keeps its original successor, including earlier receipts that
    // recorded the exhausted cursor as a separate step.
    const closedByRange =
      receipt &&
      action === null &&
      result.next.position > window.through &&
      (!retained || retained.next.phase === 'window');
    if (event === null || closedByRange) {
      const { bridge: _bridge, ...rest } = state;
      return { next: { ...rest, partition: home + 1, epoch: null, phase: 'window' }, receipt };
    }
    if (action === null) return { next: { ...state, partition: home, bridge: result.next }, receipt };
    const route = event.subject === null ? null : routeOf(event.subject);
    if (route === null || (action === 'semantic' && partitionOf(route) !== home))
      throw new BindingError('binding_mismatch');
    // The event home and the Account home may differ (claim delivery). Resolve
    // the owner on the next bounded step; no foreign home is joined here.
    const { bridge: _bridge, ...rest } = state;
    const owner = await readPartition(db, partitionOf(route));
    if (!owner || owner.writeState !== 'active' || (bridgeThrough !== undefined && owner.epoch !== window.epoch))
      throw new BindingError('owner_unavailable');
    return {
      next: {
        ...rest,
        owner: action,
        partition: partitionOf(route),
        epoch: owner.epoch,
        subject: event.subject,
        after: null,
        phase: action === 'accounts' ? 'account' : 'advance',
        advance: retained?.next.advance ?? randomUUID(),
        version: null,
        projection: null,
        resumeBridge: result.next,
        ...(bridgeThrough === undefined ? {} : { bridgeThrough }),
      },
      receipt,
    };
  }
  async function scanIrrelevantCreationPrefix(
    bootstrap: string,
    state: RepairState,
    inputLimit: number,
    db: Pool,
    context: PublicFilterConsumerContext,
    cost: BindingCost,
    accounts: boolean,
    retained?: NonNullable<RepairRecord['windowBatch']>,
  ) {
    if (
      state.phase !== 'window' ||
      state.owner !== 'semantic' ||
      state.epoch !== null ||
      state.subject !== null ||
      state.projection !== null ||
      state.bridge ||
      state.resumeBridge
    )
      throw new BindingError('binding_mismatch');
    const prefix = await readPublicFilterCreationPrefix(
      db,
      {
        bootstrap: nativeId(bootstrap),
        from: state.partition,
        inputLimit,
        ...(accounts && { accounts: true }),
        ...(retained?.through === undefined ? {} : { through: retained.through }),
      },
      context,
      cost,
    );
    if (retained && prefix.length !== retained.count) throw new BindingError('owner_unavailable');
    if (!prefix.length) return null;
    const windows = prefix.map(({ window }) => window);
    return {
      next: { ...state, partition: state.partition + windows.length },
      batch: {
        from: state.partition,
        count: windows.length,
        examined: windows.length,
        digest: hash(encode({ input: state, inputLimit, prefix })),
        packed: packClosedCreationWindows(windows),
        through: windows.map(({ through }) => String(through)),
      },
    };
  }
  async function scanHeldCreationWindows(
    bootstrap: string,
    state: RepairState,
    inputLimit: number,
    db: Pool,
    context: PublicFilterConsumerContext,
    cost: BindingCost,
    retained?: RepairRecord,
  ) {
    const batch = retained?.windowBatch;
    // Saved two-pass executions keep their original 16-home command pages.
    // Ordered executions can consume the remainder of this held interval.
    const inspectEvents = !batch || batch.through !== undefined;
    const pageEnd = state.heldPageStart === undefined ? 4096 : state.heldPageStart + heldRepairHomes;
    const limit = Math.min(
      inputLimit,
      state.heldPageStart === undefined && inspectEvents ? 16 : heldRepairHomes,
      pageEnd - state.partition,
    );
    if (
      !state.heldBirth ||
      state.owner !== 'semantic' ||
      state.phase !== 'window' ||
      state.epoch !== null ||
      state.subject !== null ||
      state.after ||
      state.projection ||
      state.bridge ||
      state.resumeBridge ||
      (batch && (batch.from !== state.partition || batch.examined > limit))
    )
      throw new BindingError('binding_mismatch');
    const heads =
      batch &&
      Array.from({ length: batch.examined }, (_, index) => {
        const partition = state.partition + index;
        const window = creationWindowFromBatch(batch, partition) ?? retained?.next.bridge;
        if (!window || window.partition !== partition) throw new BindingError('binding_mismatch');
        return String(window.through);
      });
    const birth = state.heldBirth;
    const { rows, quiet } = await withReadTransaction(
      db,
      async (client) => {
        const rows = await readHeldRepairHomes(
          client,
          {
            bootstrap: nativeId(bootstrap),
            birth,
            partition: state.partition,
            limit,
            after: null,
            inventory: false,
          },
          context,
          heads ? { heads, key: null } : undefined,
          cost,
        );
        const quiet = inspectEvents
          ? await readHeldQuietCommands(
              client,
              rows,
              Math.min(inputLimit, state.heldPageStart === undefined ? 32 : 96),
              cost,
            )
          : null;
        return { rows, quiet };
      },
      context.deadline,
    );
    const closed: PublicFilterCreationWindow[] = [];
    let open: PublicFilterCreationWindow | undefined;
    for (const row of rows) {
      const base = BigInt(row.base),
        through = BigInt(row.head);
      const window = {
        partition: row.partition,
        epoch: row.epoch,
        receipt: row.receipt,
        heldBirth: state.heldBirth,
        base,
        through,
        position: base + 1n,
        sequence: 0,
        eventCount: null,
      };
      if (through !== base && !quiet?.has(row.partition)) {
        // Bind the nonempty closed prefix separately so its per-home through
        // positions are independently decodable by the receiver. Old compact
        // pages can include the first open home in the same receipt.
        if (!inspectEvents || closed.length === 0) open = window;
        break;
      }
      closed.push(window);
    }
    const commandProof = inspectEvents && !open;
    const examined = closed.length + Number(!!open);
    return {
      next: open
        ? { ...state, partition: open.partition, epoch: open.epoch, phase: 'bridge' as const, bridge: open }
        : state.heldPageStart !== undefined && state.partition + examined === pageEnd && pageEnd < 4096
          ? { ...state, heldPageStart: pageEnd, partition: pageEnd, phase: 'scan' as const }
          : { ...state, partition: state.partition + examined },
      batch: {
        from: state.partition,
        count: closed.length,
        examined,
        packed: packClosedCreationWindows(closed),
        ...(commandProof && { through: closed.map((w) => String(w.through)) }),
        digest: hash(
          encode({
            input: state,
            inputLimit,
            rows: rows.slice(0, examined),
            ...(commandProof && { commands: closed.map((w) => quiet!.get(w.partition) ?? []) }),
          }),
        ),
      },
    };
  }
  async function scanCreationWindows(
    bootstrap: string,
    state: RepairState,
    inputLimit: number,
    db: Pool,
    cost: BindingCost,
    retained?: Pick<RepairRecord, 'windowBatch' | 'next'>,
  ): Promise<Readonly<{ next: RepairState; batch: NonNullable<RepairRecord['windowBatch']> }>> {
    if (
      state.phase !== 'window' ||
      state.owner !== 'semantic' ||
      state.partition < 0 ||
      state.partition >= 4096 ||
      state.subject !== null ||
      state.bridge ||
      state.resumeBridge ||
      state.projection !== null
    )
      throw new BindingError('binding_mismatch');
    const maxHomes = Math.min(inputLimit, repairHomeBatchLimit, 4096 - state.partition);
    const limit = retained?.windowBatch?.examined ?? maxHomes;
    if (!Number.isInteger(limit) || limit < 1 || limit > maxHomes) throw new BindingError('binding_mismatch');
    const consumer = publicFilterCreationConsumer(nativeId(bootstrap));
    cost.rows += limit * 2;
    cost.dependencyPoints += limit * 2;
    cost.inputKeys += limit;
    const rows = await nativeSourceQuery(db, repairWindowScan, {
      bootstrap: nativeId(bootstrap),
      consumer,
      partition_no: state.partition,
      through: state.partition + limit - 1,
      replaying: retained !== undefined,
    });
    if (rows.length < 1 || rows.length > limit || (retained && rows.length !== limit))
      throw new BindingError('binding_mismatch');
    const closed: PublicFilterCreationWindow[] = [];
    const originalRows: (typeof rows)[number][] = [];
    const retainedOpen = retained?.next.bridge;
    let open: PublicFilterCreationWindow | undefined;
    for (const [index, row] of rows.entries()) {
      const partition = state.partition + index;
      if (
        row.partition_no !== partition ||
        row.epoch === null ||
        row.write_state !== 'active' ||
        row.owner_epoch !== row.epoch ||
        !row.complete ||
        row.creation_consumer !== consumer ||
        row.base === null ||
        row.receipt === null ||
        row.head === null ||
        row.checkpoint === null ||
        (row.checkpoint_epoch !== null && row.checkpoint_epoch !== row.epoch)
      )
        throw new BindingError('owner_unavailable');
      if (index === 0 && state.epoch !== null && state.epoch !== row.epoch)
        throw new BindingError('configuration_changed');
      const base = BigInt(row.base);
      const head = BigInt(row.head);
      const checkpoint = BigInt(row.checkpoint);
      // Only the final home could be open in the saved scan. Later appends
      // must leave its bridge and the digest for all examined homes intact.
      const through = retained ? (retainedOpen?.partition === partition ? retainedOpen.through : base) : head;
      if (
        base < 0n ||
        typeof through !== 'bigint' ||
        through < base ||
        head < through ||
        checkpoint > base ||
        !/^[0-9a-f]{64}$/.test(row.receipt)
      )
        throw new BindingError('configuration_changed');
      originalRows.push(retained ? { ...row, head: String(through) } : row);
      const window: PublicFilterCreationWindow = {
        partition,
        epoch: row.epoch,
        receipt: row.receipt,
        base,
        through,
        position: base + 1n,
        sequence: 0,
        eventCount: null,
      };
      if (through === base) closed.push(window);
      else {
        if (index !== rows.length - 1) throw new BindingError('binding_mismatch');
        open = window;
      }
    }
    const unused = limit - rows.length;
    cost.rows -= unused * 2;
    cost.dependencyPoints -= unused * 2;
    cost.inputKeys -= unused;
    cost.candidates += rows.length;
    const next: RepairState = open
      ? { ...state, epoch: open.epoch, phase: 'bridge', bridge: open }
      : { ...state, partition: state.partition + rows.length, epoch: null, phase: 'window' };
    return {
      next,
      batch: {
        from: state.partition,
        count: closed.length,
        examined: rows.length,
        digest: hash(encode({ input: state, inputLimit, consumer, rows: originalRows })),
        packed: packClosedCreationWindows(closed),
      },
    };
  }
  function producedRepair(
    bootstrap: string,
    execution: string,
    step: string,
    projection: Projection,
    locator: PublicFilterRepairLocator,
  ): PublicSourceRepair {
    const receipt = Object.freeze({
      bootstrap,
      execution,
      step,
      locatorDigest: hash(encode(locator)),
      [nativeSourceRepairReceipt]: true as const,
    });
    return {
      kind: locator.dependencies.some(
        (dependency) => 'route' in dependency && partitionOf(dependency.route) !== projection.source.partition,
      )
        ? 'foreign'
        : 'local',
      locator,
      source: projection.source,
      projection,
      receipt,
    };
  }
  function ordinaryRepairAdvance(state: RepairState): boolean {
    return (
      state.phase === 'advance' &&
      state.owner !== 'accounts' &&
      state.subject !== null &&
      state.after?.id === state.subject &&
      state.epoch !== null &&
      state.version === null &&
      state.projection === null &&
      state.heldBirth === undefined &&
      state.heldPageStart === undefined &&
      state.detailedHeldScan === undefined &&
      state.bridge === undefined &&
      state.resumeBridge === undefined &&
      state.bridgeThrough === undefined &&
      state.resumeAccountScan === undefined
    );
  }

  function repairProjectionState(record: RepairRecord, fusedAdvanceAllowed: boolean): RepairState {
    const { input } = record;
    const version = record.output?.advancedVersion;
    if (version === undefined) {
      if (input.phase !== 'project') throw new BindingError('binding_mismatch');
      return input;
    }
    if (!fusedAdvanceAllowed || !ordinaryRepairAdvance(input) || typeof version !== 'bigint')
      throw new BindingError('binding_mismatch');
    return { ...input, phase: 'project', version };
  }

  async function currentRepairHome(
    bootstrap: string,
    execution: string,
    state: RepairState,
    source: PublicFilterProjectionObservation,
    db: Pool,
    settlement?: PublicFilterQueriedObservation['consumer'],
  ): Promise<void> {
    const route = routeOf(state.subject!);
    if (
      route === null ||
      partitionOf(route) !== state.partition ||
      state.phase !== 'project' ||
      state.version === null ||
      state.epoch === null ||
      source.subject !== state.subject ||
      source.partition !== state.partition ||
      source.epoch !== state.epoch ||
      source.position < state.version ||
      (state.bridgeThrough !== undefined && state.version < state.bridgeThrough)
    )
      throw new BindingError('binding_mismatch');
    const home = {
      partition_no: state.partition,
      bootstrap: nativeId(bootstrap),
      execution,
      step: state.advance,
      route,
      subject_id: state.subject!,
      source_position: String(source.position),
      security_revision: source.securityRevision,
      current_release: source.currentRelease,
      revision: source.revision,
      terminal: source.terminal,
    };
    let current = await nativeSourceQuery(db, repairCurrent, home);
    // Only settlement can reopen a verified historical page. The source home
    // must prove that its current writer already covers the later edit. Search
    // still has to reopen that writer's receipt and its physical winner.
    if (!current && settlement && source.terminal === state.subject)
      current = await nativeSourceQuery(db, repairRevised, {
        ...home,
        physical_target: settlement.physicalTarget,
        incarnation: settlement.incarnation,
      });
    if (!current || current.owner_epoch !== source.epoch || BigInt(current.position) !== state.version)
      throw new BindingError('configuration_changed');
  }
  let lastRepairBinding: { release: PublicFilterProjectionMeaning['release']; key: string; digest: string } | undefined;
  function repairChain(bootstrap: PublicSourceBootstrap, joined: Joined) {
    if (!joined.execution) throw new BindingError('execution_missing');
    const basis = {
      definition: bootstrap.definition,
      consumer: bootstrap.consumer,
      snapshot: bootstrap.snapshot,
      covered: joined.covered,
      queried: joined.queried,
      execution: joined.execution,
    };
    // The native definition reader resolves the release before each call.
    // Its frozen body can reuse the original chain digest for identical inputs.
    const { release, ...meaning } = basis.definition.meaning;
    const key = encode({ ...basis, definition: { ...basis.definition, meaning } });
    if (lastRepairBinding?.release !== release || lastRepairBinding.key !== key)
      lastRepairBinding = { release, key, digest: hash(encode(basis)) };
    return {
      bootstrap: nativeId(bootstrap.id),
      execution: joined.execution.id,
      binding: lastRepairBinding.digest,
    };
  }
  async function accountRepairKey(state: RepairState, db: Pool, cost: BindingCost) {
    const claims = state.claimInputs === true;
    cost.inputKeys += claims ? 3 : 2;
    // Return each arm's admitted point so actual rows and bytes, including the
    // losing lookahead, are charged. The bounded merge never scans a home.
    const keys = (
      await db.query<{ route: number; id: string }>(
        `SELECT route,id::text FROM (
         (SELECT route,account_id AS id FROM access.account
          WHERE route >= $1 AND route < $2 AND (route,account_id)>($3,$4::uuid)
          ORDER BY route,account_id LIMIT 1)
         UNION ALL
         (SELECT route,account_id AS id FROM access.account_discovery_intent
          WHERE route >= $1 AND route < $2 AND (route,account_id)>($3,$4::uuid)
          ORDER BY route,account_id LIMIT 1)
         ${
           claims
             ? `UNION ALL
         (SELECT route,account_id AS id FROM access.account_discovery_claim_intent
          WHERE route >= $1 AND route < $2 AND (route,account_id)>($3,$4::uuid)
          ORDER BY route,account_id LIMIT 1)`
             : ''
         }
       ) keys`,
        [
          state.partition * 16,
          (state.partition + 1) * 16,
          state.after?.route ?? state.partition * 16,
          state.after?.id ?? '00000000-0000-0000-0000-000000000000',
        ],
      )
    ).rows;
    return keys.sort((a, b) => a.route - b.route || Buffer.compare(Buffer.from(a.id), Buffer.from(b.id)))[0];
  }
  async function nextAccountRepairFromKey(
    state: RepairState,
    key: { route: number; id: string } | undefined,
    db: Pool,
  ): Promise<RepairState> {
    if (state.epoch === null || state.resumeAccountScan || state.resumeBridge)
      throw new BindingError('binding_mismatch');
    if (!key)
      return {
        ...state,
        partition: state.partition + 1,
        after: null,
        epoch: null,
      };
    const route = routeOf(key.id);
    if (route === null) throw new BindingError('binding_mismatch');
    const home = partitionOf(route);
    if (home === state.partition) return { ...state, subject: key.id, after: key, phase: 'account' };
    if (state.claimInputs !== true) throw new BindingError('binding_mismatch');
    // A claim's route is not the Account's route. Keep its exact original raw
    // key frontier, release that home, then read the actual Account owner.
    const owner = await readPartition(db, home);
    if (!owner || owner.writeState !== 'active') throw new BindingError('owner_unavailable');
    return {
      ...state,
      partition: home,
      epoch: owner.epoch,
      subject: key.id,
      after: null,
      phase: 'account',
      resumeAccountScan: {
        partition: state.partition,
        epoch: state.epoch,
        after: key,
      },
    };
  }
  async function nextAccountRepair(state: RepairState, db: Pool, cost: BindingCost): Promise<RepairState> {
    return nextAccountRepairFromKey(state, await accountRepairKey(state, db, cost), db);
  }
  async function scanAccountHomes(
    state: RepairState,
    inputLimit: number,
    db: Pool,
    cost: BindingCost,
  ): Promise<Readonly<{ next: RepairState; receipt: NonNullable<RepairRecord['scan']> }>> {
    if (
      state.owner !== 'accounts' ||
      state.phase !== 'scan' ||
      state.partition < 0 ||
      state.partition >= 4096 ||
      state.subject !== null ||
      state.projection !== null ||
      state.resumeAccountScan ||
      state.resumeBridge
    )
      throw new BindingError('binding_mismatch');
    const claims = state.claimInputs === true;
    const arms = claims ? 3 : 2;
    const limit = Math.min(inputLimit, repairHomeBatchLimit, 4096 - state.partition);
    const through = state.partition + limit - 1;
    cost.inputKeys += limit * arms;
    const rows = await nativeSourceQuery(db, repairAccountScan, {
      partition_no: state.partition,
      through,
      after_route: state.after?.route ?? state.partition * 16,
      after_id: state.after?.id ?? '00000000-0000-0000-0000-000000000000',
      claim_inputs: claims,
    });
    if (rows.length < 1 || rows.length > limit) throw new BindingError('binding_mismatch');
    cost.inputKeys -= (limit - rows.length) * arms;
    for (const [index, row] of rows.entries()) {
      const home = state.partition + index;
      const count = row.candidate_count === null ? 0 : Number(row.candidate_count);
      const keys: unknown = row.candidate_keys;
      if (
        row.partition_no !== home ||
        row.epoch === null ||
        row.write_state !== 'active' ||
        !Number.isSafeInteger(count) ||
        count < 0 ||
        count > arms ||
        !Array.isArray(keys) ||
        keys.length !== count ||
        (count === 0) !== (row.route === null && row.account_id === null) ||
        (count > 0 && (row.route === null || row.account_id === null)) ||
        (index < rows.length - 1 && count !== 0)
      )
        throw new BindingError('owner_unavailable');
      for (const candidate of keys) {
        if (
          !Array.isArray(candidate) ||
          candidate.length !== 2 ||
          !Number.isInteger(candidate[0]) ||
          candidate[0] < home * 16 ||
          candidate[0] >= (through + 1) * 16 ||
          typeof candidate[1] !== 'string' ||
          !uuid.test(candidate[1])
        )
          throw new BindingError('binding_mismatch');
      }
      if (index === 0 && state.epoch !== null && state.epoch !== row.epoch)
        throw new BindingError('configuration_changed');
      if (count > 0) {
        const homeEnd = (home + 1) * 16;
        if (keys[0][0] >= homeEnd || keys[0][0] !== row.route || keys[0][1] !== row.account_id)
          throw new BindingError('binding_mismatch');
        // The SQL meter counts aggregate home rows and all raw bytes.
        cost.rows += count;
        cost.dependencyPoints += count;
        cost.candidates += count;
        // Only the first occupied home's keys belong to the replayed receipt.
        const homeKeys = keys.filter(([route]) => route < homeEnd);
        if (homeKeys.length < count)
          rows[index] = { ...row, candidate_count: homeKeys.length, candidate_keys: homeKeys };
      }
    }
    const last = rows.at(-1)!;
    const key = last.route === null ? undefined : { route: last.route, id: last.account_id! };
    const positioned: RepairState = {
      ...state,
      partition: last.partition_no,
      epoch: last.epoch,
      after: key ?? null,
    };
    const next = key
      ? await nextAccountRepairFromKey(positioned, key, db)
      : {
          ...state,
          partition: state.partition + rows.length,
          after: null,
          epoch: null,
        };
    return {
      next,
      receipt: {
        kind: 'accounts',
        homes: rows.length,
        digest: hash(encode({ input: state, inputLimit, rows })),
      },
    };
  }
  // A single-home bridge keeps its historical window successor for ACK decoding.
  function atHeldBridgePageEnd(state: RepairState) {
    return (
      state.phase === 'window' &&
      state.heldPageStart !== undefined &&
      state.partition < 4096 &&
      state.partition === state.heldPageStart + heldRepairHomes
    );
  }
  function terminalRepairState(state: RepairState): boolean {
    return (
      state.partition === 4096 &&
      state.owner === 'semantic' &&
      state.phase === 'window' &&
      state.subject === null &&
      state.after === null &&
      state.epoch === null &&
      state.version === null &&
      state.projection === null &&
      state.bridge === undefined &&
      state.resumeBridge === undefined &&
      state.bridgeThrough === undefined &&
      state.resumeAccountScan === undefined &&
      state.claimInputs === true
    );
  }
  function subjectHomeScan(state: RepairState): boolean {
    return (
      state.owner !== 'accounts' &&
      state.phase === 'scan' &&
      state.partition < 4096 &&
      state.subject === null &&
      state.projection === null &&
      state.version === null &&
      state.bridge === undefined &&
      state.resumeBridge === undefined &&
      state.bridgeThrough === undefined &&
      state.resumeAccountScan === undefined
    );
  }
  async function repairNative(
    bootstrap: PublicSourceBootstrap,
    joined: Joined & { cut: Awaited<ReturnType<typeof loadBootstrap>> },
    request: {
      execution: string;
      frontier: string | null;
      inputLimit: number;
      homeLimit?: number;
      compactSubjectCuts?: true;
      scanOnly?: true;
    },
    db: Pool,
    cost: BindingCost,
    context: PublicFilterConsumerContext,
  ): Promise<PublicSourceRepairPage> {
    const id = nativeId(bootstrap.id);
    if (
      !request.execution ||
      request.execution.length > 4096 ||
      (request.frontier !== null && !uuid.test(request.frontier))
    )
      throw new BindingError('binding_mismatch');
    const chain = repairChain(bootstrap, joined);
    const heldBirth = joined.cut.row.held_birth ?? undefined;
    const originalSubject = boundSubjectPublication(joined.cut, {
      execution: request.execution,
      queried: joined.queried,
    });
    if (heldBirth !== undefined && !originalSubject) throw new BindingError('binding_mismatch');
    const mixed = 'representation' in bootstrap.definition.capture;
    const groupedRepair = mixed || stockSubjectRepairAdvance(joined.cut, originalSubject);
    const keys = { bootstrap: id, execution: request.execution, predecessor: request.frontier ?? '' };
    const retainedLink =
      originalSubject || (mixed && request.frontier !== null)
        ? await nativeSourceQuery(db, repairLink, { ...keys, binding: chain.binding })
        : null;
    // A mixed predecessor may still need recovery. Read its successor after recovery in that case.
    const link = originalSubject || retainedLink?.predecessor_verified ? retainedLink : null;
    async function readVerifiedFrontier(step: string) {
      const row = await nativeSourceQuery(db, repairState, {
        bootstrap: id,
        execution: request.execution,
        step,
      });
      return row?.verified_binding === chain.binding && row.verified_root !== null && row.verified_ordinal !== null
        ? row
        : null;
    }
    let previous =
      request.frontier === null
        ? null
        : link
          ? link.predecessor_verified && link.predecessor_state !== null && link.predecessor_complete !== null
            ? { state: link.predecessor_state, complete: link.predecessor_complete }
            : null
          : await readVerifiedFrontier(request.frontier);
    if (request.scanOnly && (!previous || previous.complete || request.homeLimit !== repairHomeBatchLimit))
      throw new BindingError('owner_unavailable');
    if (request.frontier !== null && !previous) {
      const tip = await readPublicFilterRepairVerificationTip(db, chain);
      if (tip?.complete) throw new BindingError('binding_mismatch');
      const verified = await bootstrapBinding.readRepairStep!(
        {
          bootstrap: bootstrap.id,
          queried: joined.queried,
          execution: request.execution,
          predecessor: tip?.step ?? null,
        },
        context,
      );
      addCost(cost, verified.cost);
      if (verified.status !== 'verified') return fail('owner_unavailable', cost);
      previous = await readVerifiedFrontier(request.frontier);
      if (!previous) return fail('owner_unavailable', cost);
    }
    const old = !link
      ? await nativeSourceQuery(db, repairRead, keys)
      : link.step !== null && link.state !== null && link.complete !== null
        ? { ...link, step: link.step, state: link.state, complete: link.complete }
        : null;
    if (old && (old.receipt_protocol !== 1 || old.input_limit === null)) throw new BindingError('owner_unavailable');
    const retainedLocatorDigests = old
      ? unpackRepairLocatorDigests(old.repair_locator_digests, old.input_limit!)
      : null;
    const replay = old ? decode<RepairRecord>(old.state) : null;
    if (request.scanOnly) {
      const predecessor = decode<RepairRecord>(previous!.state);
      if (
        !originalSubject ||
        predecessor.scan?.kind !== 'semantic' ||
        !subjectHomeScan(predecessor.next) ||
        (replay &&
          (replay.scan?.kind !== 'semantic' || encode(replay.input) !== encode(predecessor.next) || old!.complete))
      )
        throw new BindingError('owner_unavailable');
    }
    const step = old?.step ?? randomUUID();
    let state: RepairState;
    if (replay) state = replay.input;
    else if (previous) {
      if (previous.complete) throw new BindingError('binding_mismatch');
      state = decode<RepairRecord>(previous.state).next;
    } else
      state = {
        partition: 0,
        after: null,
        subject: null,
        phase: 'scan',
        advance: randomUUID(),
        version: null,
        epoch: null,
        projection: null,
        claimInputs: true,
        ...(heldBirth !== undefined && { heldBirth }),
        ...(heldBirth !== undefined && joined.cut.row.subscription_protocol === 1 && { heldPageStart: 0 }),
      };
    if (state.heldBirth !== heldBirth) throw new BindingError('binding_mismatch');
    const scansHomes =
      state.partition < 4096 &&
      ((state.phase === 'scan' && (mixed || state.owner !== 'accounts') && (!replay || replay.scan)) ||
        (state.phase === 'window' && state.owner !== 'accounts' && (!replay || replay.windowBatch)));
    // A pending Account home can seek three native keys. Keep both reads of
    // its original scan and the Search page writes inside the same allowance.
    const fundedHomes = scansHomes ? (request.homeLimit ?? request.inputLimit) : request.inputLimit;
    const mixedCreation = mixed && scansHomes && state.phase === 'window' && request.homeLimit !== undefined;
    // Two reads of a creation prefix can use 192 points each. This leaves the
    // remainder of the existing 768-input repair reservation for native custody
    // and the cheaper empty-window seek.
    const offeredLimit =
      state.owner === 'accounts'
        ? Math.max(request.inputLimit, Math.min(fundedHomes, 96))
        : mixedCreation
          ? Math.min(192, fundedHomes + Math.floor(fundedHomes / 2))
          : fundedHomes;
    // A lost reply or upgrade replays the exact original range and digest.
    const inputLimit = old?.input_limit ?? offeredLimit;
    if (
      inputLimit !== offeredLimit &&
      inputLimit !== request.inputLimit &&
      !(mixedCreation && inputLimit === fundedHomes)
    )
      throw new BindingError('owner_unavailable');
    // A lost Search reply can leave a verified empty key scan at this exact
    // predecessor. Return that immutable intent and let the independent reader
    // reopen current Source authority and check the original range.
    if (
      originalSubject &&
      heldBirth === undefined &&
      link &&
      old &&
      replay &&
      !old.complete &&
      replay.scan?.kind === 'semantic' &&
      subjectHomeScan(replay.input) &&
      replay.output === null &&
      replay.account === undefined &&
      retainedLocatorDigests?.length === 0 &&
      link.linked &&
      link.verified_root ===
        publicFilterRepairPageRoot(link.predecessor_root ?? chain.binding, {
          step,
          predecessor: request.frontier,
          state: old.state,
          complete: false,
          inputLimit,
          digests: old.repair_locator_digests!,
        })
    )
      return { status: 'progress', repairs: [], frontier: step, cost };
    let next = structuredClone(state);
    const unindexed = new Set<string>();
    let repairs: PublicSourceRepair[] = [],
      output: RepairRecord['output'] = null,
      account: AccountDiscoveryRepairObservation | undefined,
      scan: RepairRecord['scan'],
      windowBatch: RepairRecord['windowBatch'],
      bridgeEvents: RepairRecord['bridgeEvents'],
      complete = false;
    if (state.partition === 4096) {
      if (state.phase === 'window') {
        // Every original scan, enrollment/pin and captured event successor was
        // independently checked before extending this native prefix. Completion
        // closes that captured window; it grants neither receiver ACK nor serving.
        if (!terminalRepairState(state) || !previous) throw new BindingError('owner_unavailable');
        if (joined.cut.row.ack_protocol === 1) {
          const root = await db.query(
            `/* semantic.native-keyed:21:24 */
             SELECT 1 FROM search.public_filter_ack_range WHERE (partition_no,job,binding,first_home,width,witness)=
               (0,$1,$2,0,4096,search.public_filter_ack_range_witness($3,0,4096,search.public_filter_ack_basis_v1($4)))`,
            [request.execution, chain.binding, chain.bootstrap, joined.cut.row.subscription_protocol === 1],
          );
          if (!root.rowCount) throw new BindingError('owner_unavailable');
        }
        complete = true;
      } else if ('representation' in bootstrap.definition.capture && state.owner !== 'accounts') {
        next = {
          ...next,
          owner: 'accounts',
          partition: 0,
          after: null,
          subject: null,
          epoch: null,
          phase: 'scan',
        };
      } else {
        next = {
          ...next,
          owner: 'semantic',
          partition: 0,
          after: null,
          subject: null,
          epoch: null,
          phase: 'window',
        };
      }
    } else if (atHeldBridgePageEnd(state)) {
      next = { ...state, heldPageStart: state.partition, phase: 'scan' };
    } else if (state.phase === 'window' && heldBirth !== undefined && (!replay || replay.windowBatch)) {
      const scanned = await scanHeldCreationWindows(
        bootstrap.id,
        state,
        inputLimit,
        db,
        context,
        cost,
        replay ?? undefined,
      );
      next = scanned.next;
      windowBatch = scanned.batch;
    } else if (state.phase === 'window' && heldBirth === undefined && (!replay || replay.windowBatch)) {
      const accounts = mixed;
      const scanPrefix = replay
        ? replay.windowBatch?.through !== undefined
        : request.homeLimit !== undefined && originalSubject;
      const prefix = scanPrefix
        ? await scanIrrelevantCreationPrefix(
            bootstrap.id,
            state,
            inputLimit,
            db,
            context,
            cost,
            accounts,
            replay?.windowBatch,
          )
        : null;
      const windows =
        prefix ?? (await scanCreationWindows(bootstrap.id, state, inputLimit, db, cost, replay ?? undefined));
      const closed =
        !replay &&
        accounts &&
        (windows.next.phase === 'bridge' ||
          (mixedCreation &&
            (windows.batch?.count ?? 0) < Math.min(4096 - state.partition, mixedCreationPrefixHomes(inputLimit))))
          ? await scanIrrelevantCreationPrefix(bootstrap.id, state, inputLimit, db, context, cost, true)
          : null;
      const scanned = closed && closed.next.partition > windows.next.partition ? closed : windows;
      next = scanned.next;
      windowBatch = scanned.batch;
    } else if (state.phase === 'window' || state.phase === 'bridge') {
      const bridge = await advanceCreationBridge(
        bootstrap.id,
        state,
        db,
        context,
        'representation' in bootstrap.definition.capture,
        cost,
        {
          inputLimit,
          batch:
            heldBirth !== undefined ||
            request.homeLimit !== undefined ||
            mixed ||
            admitsPreparedSubjectEvents(joined.cut, inputLimit),
          subjectRange:
            boundSubjectPublication(joined.cut, { execution: request.execution, queried: joined.queried }) &&
            (heldBirth !== undefined || request.homeLimit !== undefined || replay !== null),
          ...(replay ? { retained: replay } : {}),
        },
      );
      next = bridge.next;
      bridgeEvents = bridge.receipt;
    } else if (state.phase === 'scan' && (!replay || replay.scan)) {
      if (state.owner === 'accounts') {
        const scanned = await scanAccountHomes(state, inputLimit, db, cost);
        next = scanned.next;
        scan = scanned.receipt;
      } else {
        const scanned = await scanSemanticHomes(
          id,
          context,
          state,
          inputLimit,
          db,
          cost,
          mixed,
          replay ?? undefined,
          request.compactSubjectCuts === true &&
            joined.cut.row.ack_protocol === 1 &&
            joined.cut.row.subscription_protocol === 1,
          // A scan-only continuation reserves just the key seek. An existing
          // receipt must always replay the original range and release.
          (groupedRepair || preparedStatementFacet(joined.cut)) && (!request.scanOnly || replay?.scan?.emptyBooks)
            ? bootstrap.definition.meaning.digest
            : undefined,
        );
        next = scanned.next;
        scan = scanned.receipt;
        windowBatch = scanned.windowBatch;
      }
    } else {
      const owner = await readPartition(db, state.partition);
      if (!owner || owner.writeState !== 'active') throw new BindingError('owner_unavailable');
      if (state.epoch !== null && state.epoch !== owner.epoch) throw new BindingError('configuration_changed');
      next.epoch = owner.epoch;
      if (state.owner === 'accounts') {
        if (state.phase === 'scan') {
          // Raw owner keys include fenced/tombstoned rows and outstanding native
          // deletion intents. Each arm seeks one indexed key; no live-only page
          // may silently drop a previously indexed Account.
          next = await nextAccountRepair(next, db, cost);
        } else if (state.phase === 'account' && state.subject !== null) {
          // Access already compares two native observations. Reopen that proof
          // once and compare a retained input when replaying an original page.
          const current = await ports.access.readAccountRepair(db, state.subject, context);
          const original = replay?.account;
          account = original ?? current;
          if (
            account.head.partition !== state.partition ||
            account.head.epoch !== owner.epoch ||
            (original && !isDeepStrictEqual({ ...current, position: original.position }, original))
          )
            throw new BindingError('configuration_changed');
          cost.inputKeys += 2;
          cost.candidates++;
          next = state.resumeBridge
            ? resumeCreationBridge(next)
            : state.resumeAccountScan
              ? resumeAccountScan(next)
              : { ...next, subject: null, phase: 'scan' };
        } else throw new BindingError('binding_mismatch');
      } else if (state.phase === 'scan') {
        const key = await nativeSourceQuery(db, repairKeys, {
          partition_no: state.partition,
          after_route: state.after?.route ?? state.partition * 16,
          after_id: state.after?.id ?? '00000000-0000-0000-0000-000000000000',
        });
        if (!key)
          next = {
            ...next,
            partition: state.partition + 1,
            after: null,
            epoch: null,
          };
        else {
          // Raw keys include hidden/redirected/rejected originals. No returned-hit subset supplies work.
          cost.candidates++;
          next = {
            ...next,
            subject: key.subject_id,
            after: { route: key.route, id: key.subject_id },
            phase: 'advance',
            advance: replay?.next.advance ?? randomUUID(),
            version: null,
            projection: null,
          };
        }
      } else if (state.phase === 'advance' && replay?.output?.advancedVersion !== undefined) {
        // The projection's final native home check reopens the exact committed command.
        next = repairProjectionState(replay, groupedRepair);
      } else if (state.phase === 'advance') {
        const route = routeOf(state.subject!);
        if (route === null || partitionOf(route) !== state.partition) throw new BindingError('binding_mismatch');
        const values = {
          partition_no: state.partition,
          bootstrap: id,
          execution: request.execution,
          step: state.advance,
          route,
          subject_id: state.subject!,
        };
        // A saved successor can only replay its original committed advancement.
        // Revalidate the receipt without taking the owner command lock again.
        const retained = replay ? await nativeSourceQuery(db, repairVersion, values) : null;
        if (replay && !retained) throw new BindingError('owner_unavailable');
        const advance = () =>
          runCommand(
            db,
            {
              maintenance: true,
              partition: state.partition,
              deadline: context.deadline,
              clock: ports.sourceOrigin(sourceReader(bootstrap.definition))?.clock ?? systemClock,
            },
            async (tx) => {
              const existing = await nativeSourceQuery(tx, repairVersion, values);
              if (existing && (existing.transaction_id === null || existing.native_xid === null))
                throw new BindingError('owner_unavailable');
              if (existing) return noEffect(existing);
              // The original advancement and its first genuine keyed privacy
              // baseline are both attempted writes, including a lost CAS.
              cost.resultWrites += 2;
              const result = await nativeSourceQuery(tx, repairAdvance, {
                ...values,
                transaction_id: currentCommand(tx).transactionId,
              });
              const inserted = Array.isArray(result) ? result[0] : result;
              if (!inserted) throw new BindingError('owner_unavailable');
              return {
                value: inserted,
                events: [
                  {
                    type: 'com.rezics.semantic.public-source.advanced.v1',
                    subject: state.subject!,
                    data: {
                      id: state.subject!,
                      bootstrap: id,
                      execution: request.execution,
                    },
                  },
                ],
              };
            },
          );
        const advancement = retained ? { value: retained, position: owner.position } : await advance();
        const position = BigInt(advancement.value.position);
        if (
          advancement.value.transaction_id === null ||
          advancement.value.native_xid === null ||
          advancement.value.owner_epoch !== owner.epoch ||
          position > advancement.position ||
          (state.bridgeThrough !== undefined && position < state.bridgeThrough)
        )
          throw new BindingError('configuration_changed');
        next = {
          ...next,
          version: position,
          phase: 'project',
        };
      }
      const advanceAndProject =
        groupedRepair &&
        ordinaryRepairAdvance(state) &&
        (replay
          ? replay.output?.advancedVersion !== undefined
          : request.homeLimit === repairHomeBatchLimit && request.inputLimit === 64);
      const project = state.phase === 'project' ? state : advanceAndProject ? next : undefined;
      if (project) {
        const source = sourceReader(bootstrap.definition);
        const origin = ports.sourceOrigin(source);
        if (!origin) throw new BindingError('source_missing');
        if (
          replay?.output &&
          (!replay.output.request ||
            replay.output.request.inputLimit !== inputLimit ||
            encode(replay.output.request.frontier) !== encode(project.projection))
        )
          throw new BindingError('binding_mismatch');
        const page = await readOriginalPublicFilterProjectionPage(
          origin,
          {
            subject: project.subject!,
            meaning: bootstrap.definition.meaning,
            inputLimit,
            frontier: project.projection,
            context,
          },
          {
            bootstrap: nativeId(bootstrap.id),
            execution: request.execution,
            predecessor: request.frontier,
          },
          ports.access,
        );
        addCost(cost, page.cost);
        if (page.status === 'progress' || page.status === 'complete') {
          if (
            page.source.partition !== project.partition ||
            page.source.subject !== project.subject ||
            page.source.epoch !== owner.epoch ||
            project.version === null ||
            page.source.position < project.version
          )
            throw new BindingError('binding_mismatch');
          await currentRepairHome(bootstrap.id, request.execution, project, page.source, db);
          // A complete Source page may contain an exact statement that the
          // scalar matcher cannot represent, even without a repair locator.
          if (originalSubject && !old) {
            for (const row of page.records) {
              const facet = row.indexed?.facet;
              if (
                facet?.kind === 'item' ||
                facet?.kind === 'code' ||
                facet?.kind === 'time' ||
                (facet?.kind === 'quantity' && facet.indexedAmount !== undefined)
              )
                continue;
              unindexed.add(publicFilterCoverageKey({ kind: 'property', property: row.statement.property.id }));
            }
          }
          const digest = projectionDigest(page);
          if (
            retainedLocatorDigests &&
            !isDeepStrictEqual(
              page.repairLocators.map((locator) => hash(encode(locator))),
              retainedLocatorDigests,
            )
          )
            throw new BindingError('binding_mismatch');
          if (replay?.output && replay.output.digest !== digest) throw new BindingError('binding_mismatch');
          output = replay?.output ?? {
            digest,
            source: page.source,
            frontier: page.frontier,
            ...(advanceAndProject && { advancedVersion: project.version }),
            request: {
              inputLimit,
              frontier: project.projection,
            },
          };
          // This frontier was emitted by the real Source. Replays revalidate the exact source/version/content.
          const projection = { ...page, frontier: output.frontier };
          repairs = page.repairLocators.map((locator) => ({
            kind: locator.dependencies.some(
              (dependency) => 'route' in dependency && partitionOf(dependency.route) !== project.partition,
            )
              ? ('foreign' as const)
              : ('local' as const),
            locator,
            source: page.source,
            projection,
            receipt: Object.freeze({
              [nativeSourceRepairReceipt]: true as const,
              bootstrap: bootstrap.id,
              execution: request.execution,
              step,
              locatorDigest: hash(encode(locator)),
            }),
          }));
          next =
            page.status === 'complete'
              ? project.resumeBridge
                ? resumeCreationBridge(next)
                : {
                    ...next,
                    subject: null,
                    phase: 'scan',
                    projection: null,
                    version: null,
                  }
              : { ...next, projection: output.frontier };
        } else if (!advanceAndProject || replay || page.status === 'changed') {
          if (page.status === 'changed') throw new BindingError('binding_mismatch');
          throw new BindingError(
            page.reason === 'identity_pending'
              ? 'identity_pending'
              : page.reason === 'deadline'
                ? 'deadline'
                : 'owner_unavailable',
          );
        }
        // A fresh advance can still checkpoint on its own while projection is pending.
      }
    }
    checkDeadline(context);
    const record: RepairRecord = {
      input: state,
      next,
      output,
      ...(scan ? { scan } : {}),
      ...(windowBatch ? { windowBatch } : {}),
      ...(bridgeEvents ? { bridgeEvents } : {}),
      ...(account ? { account } : {}),
    };
    if (replay && encode(record) !== encode(replay)) throw new BindingError('binding_mismatch');
    if (!old) {
      cost.inputKeys += unindexed.size;
      cost.frontierWrites += unindexed.size;
      cost.dependencyPoints += unindexed.size;
      cost.rows += unindexed.size;
      const saved = await nativeSourceQuery(db, repairSave, {
        unindexed_keys: [...unindexed].sort(),
        bootstrap: id,
        execution: request.execution,
        step,
        predecessor: request.frontier ?? '',
        state: encode(record),
        complete,
        input_limit: inputLimit,
        repair_locator_digests: packRepairLocatorDigests(
          repairs.map((repair) => repair.locator),
          inputLimit,
        ),
      });
      // A concurrent successor cannot discard an independently produced Source page. Retry its retained predecessor.
      if (!(Array.isArray(saved) ? saved[0] : saved)) throw new BindingError('binding_mismatch');
      cost.frontierWrites++;
    }
    return complete
      ? { status: 'complete', repairs, frontier: null, cost }
      : { status: 'progress', repairs, frontier: step, cost };
  }
  async function joinNativeCut(
    request: Parameters<PublicFilterSourceBinding['join']>[0],
    context: PublicFilterConsumerContext,
    mode: 'serve' | 'repair' | 'book-page' | { literalRegistration: string },
  ) {
    let input: typeof request;
    try {
      input = structuredClone(request);
    } catch {
      return fail('binding_mismatch');
    }
    const deadline = context.deadline;
    return run({ deadline }, async (cost, db) => {
      const retained =
        typeof mode === 'object'
          ? await ports.search.readLiteralDelivery!(
              pool,
              { queried: input.queried, registration: mode.literalRegistration },
              { deadline },
            )
          : await ports.search.readConsumerCustody(pool, input, { deadline });
      addCost(cost, retained.cost);
      if (retained.status !== 'found') return { ...retained, cost };
      const definition = await loadDefinition(retained.definition.readDefinition, db);
      requireSameDefinition(definition, retained.definition);
      // Custody owns immutable root input and lineage. Never compare refill frontier/size to it.
      const cut = await loadBootstrap(retained.covered.observation, db, definition);
      // First can read an already adopted cut. It cannot finish adoption, reopen
      // the preparation or substitute its build locator for the assigned observation.
      if (
        typeof mode === 'object' &&
        (cut.row.state !== 'adopted' ||
          cut.row.queried !== retained.queried.snapshot.observation ||
          !cut.row.coverage_publication ||
          retained.queried.snapshot.kind !== 'prepared' ||
          retained.queried.snapshot.generation !== 1n ||
          retained.queried.snapshot.build !== cut.bootstrap.id ||
          retained.execution !== null ||
          !isDeepStrictEqual(retained.covered, cut.bootstrap.covered))
      )
        throw new BindingError('binding_mismatch');
      if (
        cut.definition.readDefinition !== definition.readDefinition ||
        encode(cut.bootstrap.consumer) !== encode(retained.queried.consumer) ||
        cut.bootstrap.snapshot !== retained.queried.snapshot.kind ||
        cut.row.state === 'aborting' ||
        cut.row.state === 'aborted'
      )
        throw new BindingError('binding_mismatch');
      // An adopted Book cursor restores only the immutable original cut. Its
      // planned page reads this same live publication at START before dispatch.
      const originalPage =
        mode === 'book-page' &&
        retained.execution === null &&
        cut.bootstrap.bookPopulation &&
        cut.row.state === 'adopted' &&
        cut.row.queried === retained.queried.snapshot.observation;
      // Mixed resume still joins the exact cut and execution. The page's
      // population roles verify attached coverage before dispatch and disclosure.
      const mixedPage =
        input.mixedCoveragePage === true &&
        'representation' in definition.capture &&
        cut.row.coverage_publication !== null &&
        cut.row.state === 'adopted' &&
        cut.row.queried === retained.queried.snapshot.observation &&
        (retained.execution === null || retained.execution.start.observation.startsWith('population:'));
      if (mode !== 'repair' && !originalPage && !mixedPage) await requireServingCoverage(cut, db);
      if (retained.execution !== null) {
        const startLocator = retained.execution.start.observation;
        if (startLocator.startsWith('population:')) {
          const start = (
            await db.query<{
              bootstrap: string;
              read_definition: string;
              consumer: string;
              observation: string;
              covered_generation: string;
              start_generation: string;
              owner_epoch: number;
            }>(
              `/* semantic.native-keyed:1:2 */
            SELECT bootstrap::text,read_definition::text,consumer,observation,
              covered_generation::text,start_generation::text,owner_epoch
            FROM semantic.public_filter_population_start WHERE partition_no=0 AND id=$1::uuid`,
              [nativePopulationStartId(startLocator)],
            )
          ).rows[0];
          if (
            !start ||
            start.bootstrap !== cut.row.bootstrap ||
            start.read_definition !== definition.readDefinition ||
            start.consumer !== ports.search.encodeConsumer(retained.queried.consumer) ||
            start.observation !== retained.queried.snapshot.observation ||
            start.covered_generation !== cut.row.coverage_generation ||
            start.owner_epoch !== definition.source.epoch
          )
            throw new BindingError('binding_mismatch');
        } else {
          const started = startLocator === cut.bootstrap.id ? cut : await loadBootstrap(startLocator, db, definition);
          if (
            started.definition.readDefinition !== definition.readDefinition ||
            encode(started.bootstrap.consumer) !== encode(retained.queried.consumer) ||
            started.bootstrap.snapshot !== retained.queried.snapshot.kind ||
            started.row.state === 'aborting' ||
            started.row.state === 'aborted'
          )
            throw new BindingError('binding_mismatch');
          if (mode !== 'repair') await requireServingCoverage(started, db);
        }
      }
      freeze(definition);
      if (
        mode === 'serve' &&
        mixedPage &&
        retained.execution === null &&
        retained.queried.snapshot.kind === 'pit' &&
        cut.row.withdrawal_digest === null
      ) {
        retainCleanDiscoveryResume(context, {
          pool,
          queried: ports.search.encodeState(retained.queried),
          bootstrap: cut.row.bootstrap,
          ...(cut.bootstrap.bookRequest && { namedOpening: true as const }),
        });
      }
      return {
        status: 'joined' as const,
        ...(cut.bootstrap.bookPopulation ? { bookPopulation: cut.bootstrap.bookPopulation } : {}),
        ...(cut.bootstrap.bookRequest && { bookRequest: cut.bootstrap.bookRequest }),
        definition,
        queried: retained.queried,
        covered: retained.covered,
        execution: retained.execution,
        cut,
        custodyReceipt: retained,
        cost,
      };
    });
  }
  async function joinNative(
    request: Parameters<PublicFilterSourceBinding['join']>[0],
    context: PublicFilterConsumerContext,
    mode: 'serve' | 'repair' | 'book-page' = 'serve',
  ): ReturnType<PublicFilterSourceBinding['join']> {
    const joined = await joinNativeCut(request, context, mode);
    if (joined.status !== 'joined') return joined;
    const { cut: _cut, custodyReceipt: _custodyReceipt, ...result } = joined;
    return result;
  }
  function ownsSource(source: PublicFilterSource) {
    const origin = ports.sourceOrigin(source);
    return origin?.pool === pool && origin.access === access && hash(origin.routeKey) === routeDigest;
  }
  async function beginTerminal(
    request:
      | Parameters<NonNullable<PublicFilterSourceBinding['beginTerminalSubject']>>[0]
      | Parameters<NonNullable<PublicFilterSourceBinding['beginTerminalDiscovery']>>[0],
    context: PublicFilterConsumerContext,
  ) {
    const identities = request.source.readPublicFilterSubjectIdentities;
    if (!identities || !ownsSource(request.source) || !hasPublicFilterMeaningShape(request.meaning)) return;
    const { source, target, incarnation } = request;
    const { digest, release } = request.meaning;
    if (!release || typeof digest !== 'string' || !hasVerifiedReleaseDigest(release, digest)) return;
    const meaning = { digest, release };
    const capture = request.capture;
    const slots = 'purpose' in capture ? capture.size : (capture.pageSize ?? 0);
    const { deadline } = context;
    const dependencies = ports.search.deriveDependencyKeys(meaning, capture);
    // Only an exhaustive text reader can delegate its single tag to the live matcher.
    // Every raw original (including rejected candidates) and the tag remain Source keys.
    const keyword =
      !('allocation' in request) &&
      !('purpose' in capture) &&
      !('representation' in capture) &&
      (capture.sort === 'id' || capture.sort === 'name') &&
      capture.text?.kind === 'term'
        ? terminalKeywordOperand(capture.filterDocument)
        : undefined;
    if (keyword && (routeOf(keyword) === null || release.properties['schema:keywords']?.datatype !== 'wikibase-item'))
      return;
    if (
      dependencies.some(
        (key) =>
          key.kind !== 'field' &&
          key.kind !== 'type' &&
          key.kind !== 'order' &&
          !(keyword && key.kind === 'property' && key.property === 'schema:keywords'),
      )
    )
      return;
    const scopedSuggestion = 'scopedSuggestion' in request && request.scopedSuggestion === true;
    if (scopedSuggestion && (!('purpose' in capture) || slots < 3 || slots > 21 || slots % 2 !== 1)) return;
    // A single ranking of h raw hits reserves 5 + 14h inputs (at most 285).
    // A scoped refill keeps the original coverage rules for its entire window.
    const freshPrefix = 'purpose' in capture && !scopedSuggestion && slots <= 20;
    const scope = { target, incarnation, digest: meaning.digest, routeDigest, dependencies, deadline };
    const population = await withRequestDeadline(deadline, async () => {
      if ('allocation' in request)
        return beginTerminalDiscoveryPopulation(pool, {
          ...scope,
          allocation: request.allocation,
          capture: request.capture,
          ...(request.pinnedBootstrap ? { pinnedBootstrap: request.pinnedBootstrap } : {}),
          required: [...publicFilterCoverageKeys(dependencies), PUBLIC_FILTER_ACCOUNT_DOMAIN].sort(),
        });
      const validate = await beginTerminalSubjectPopulation(pool, {
        ...scope,
        purpose: 'purpose' in capture ? 'suggest' : 'search',
        ...(freshPrefix && { freshPrefix: true as const }),
        ...(keyword && { keyword: { id: keyword, release } }),
        ...(!('purpose' in capture) &&
          'sort' in capture &&
          capture.sort === 'relevance' &&
          capture.text && { intrinsicText: true as const }),
      });
      if (validate) return { validate, directory: undefined };
    });
    if (!population) return;
    const start = Object.freeze({});
    let observed = false;
    return {
      start,
      directory: population.directory,
      async observe(receipt: object) {
        if (observed || Date.now() >= deadline) return;
        observed = true;
        const observedRows =
          'allocation' in request
            ? ports.search.readTerminalDiscoveryWindow?.(receipt, start, target, incarnation, request.capture)
            : 'purpose' in request.capture
              ? ports.search.readTerminalSuggestionWindow?.(
                  receipt,
                  start,
                  target,
                  incarnation,
                  request.capture,
                  scopedSuggestion,
                )
              : ports.search.readTerminalSubjectWindow?.(receipt, start, target, incarnation, request.capture);
        const limit =
          'allocation' in request
            ? Math.min(600, 4 * slots + 4)
            : 'purpose' in capture
              ? capture.size * (scopedSuggestion ? 3 : 1)
              : terminalSubjectCandidateLimit(slots);
        if (!observedRows || observedRows.length > limit) return;
        const rows = observedRows;
        const ids = [...new Set(rows.map(({ id }) => id))];
        if (keyword && ids.includes(keyword)) return;
        if (keyword) ids.push(keyword);
        const readIdentities = identities.bind(source);
        async function ownRows() {
          if (!ids.length) return [];
          const current = await readIdentities({
            ...(keyword && { requireVisibleOriginals: true as const }),
            subjects: ids,
            meaning,
            inputLimit: Math.min(600, 6 * slots + 3),
            context: { deadline },
          });
          if (current.status !== 'observed' || current.rows.length !== ids.length) return;
          const byId = new Map(current.rows.map((row) => [row.subject, row]));
          const terminals: string[] = [];
          for (const row of rows) {
            const own = byId.get(row.id);
            if (
              !own ||
              own.partition !== row.partition ||
              (keyword && own.terminal !== row.id) ||
              own.securityRevision !== String(row.securityRevision) ||
              own.currentRelease !== meaning.digest
            )
              return;
            terminals.push(own.terminal);
          }
          return terminals;
        }
        const terminals = await ownRows();
        if (!terminals) return;
        let finished = false;
        return async () => {
          if (finished || Date.now() >= deadline) return false;
          finished = true;
          if (!isDeepStrictEqual(terminals, await ownRows())) return false;
          // Keep rejected hits and every terminal in the check. Only a direct
          // original from this exact ranking may supply its own replacement.
          const raw = freshPrefix ? rows.flatMap(({ id }, i) => (terminals[i] === id ? [id] : [])) : ids;
          return population.validate([...new Set([...ids, ...terminals])], raw);
        };
      },
    };
  }
  const binding: PublicFilterSourceBinding = {
    beginTerminalSubject(request, context) {
      return beginTerminal({ ...request, capture: structuredClone(request.capture) }, context);
    },
    async beginTerminalDiscovery(request, context) {
      const result = await beginTerminal({ ...request, capture: structuredClone(request.capture) }, context);
      if (result?.directory) return { ...result, directory: result.directory };
    },
    async beginBookRequest(request, context) {
      if (!ownsSource(request.source) || !hasPublicFilterMeaningShape(request.meaning)) return fail('binding_mismatch');
      const meaning = request.meaning;
      if (!hasVerifiedReleaseDigest(meaning.release, meaning.digest))
        return { status: 'not_covered', cost: publicFilterBindingCost() };
      const capture = structuredClone(request.capture);
      const target = { ...request.target };
      const prepareOpen = request.prepareOpen;
      const attempt = randomUUID();
      const opened = await run(context, (cost) => {
        const dependencies = ports.search.deriveDependencyKeys(meaning, capture);
        const keys = [...publicFilterCoverageKeys(dependencies), PUBLIC_FILTER_ACCOUNT_DOMAIN].sort();
        const bytes = encode(capture);
        const encodedDependencies = JSON.stringify(dependencies);
        return withBoundedCommandConnection(
          pool,
          context.deadline,
          async (db) => {
            // Each native statement gets a fresh publication snapshot. A result
            // from the attachment alone cannot grant physical PIT dispatch.
            await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            const attached = await db.query<
              CutWitness &
                DefinitionRow & {
                  bootstrap: string;
                  registration: string;
                  registered_definition: string;
                }
            >({
              name: 'semantic_attach_named_book_request_v1',
              text: `/* semantic.native-keyed:58:80:2 */
              SELECT * FROM semantic.attach_discovery_book_request($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
              values: [
                target.prefix,
                target.generation,
                target.uuid,
                target.incarnation,
                routeDigest,
                meaning.digest,
                bytes,
                encodedDependencies,
                keys,
                attempt,
                context.deadline,
              ],
            });
            const row = attached.rows[0];
            if (!row) {
              await db.query('ROLLBACK');
              return { status: 'not_covered' as const, cost };
            }
            if (attached.rowCount !== 1 || row.bootstrap !== attempt || row.book_request_capture !== bytes)
              throw new BindingError('binding_mismatch');
            const consumer = decode<PublicFilterConsumer>(row.consumer);
            if (
              consumer.physicalTarget !== target.prefix + 'discovery-g' + target.generation ||
              consumer.incarnation !== target.uuid ||
              consumer.readDefinition !== row.read_definition ||
              consumer.meaningDigest !== meaning.digest
            )
              throw new BindingError('binding_mismatch');
            const { definition, retained } = verifyNamedBookDefinition(row, meaning.release);
            const result = await beginRetained(
              {
                source: request.source,
                meaning,
                capture: definition.capture,
                consumer,
                snapshot: 'pit',
              },
              context,
              undefined,
              preparationInputLimit,
              'discovery-book-attach-only',
              definition,
              undefined,
              {
                definition: retained,
                registration: { partition: 0, id: row.registration },
                registeredDefinition: row.registered_definition,
                queried: null,
                cost: publicFilterBindingCost(),
              },
              row,
            );
            addCost(cost, result.cost);
            if (result.status === 'unavailable') throw new BindingError(result.reason);
            const fresh = result.status === 'begun' ? result.freshPit : undefined;
            if (!fresh?.transfer || !fresh.independent || result.status !== 'begun')
              throw new BindingError('binding_mismatch');
            const admission = prepareOpen(row.registration, result.bootstrap, cost.inputKeys);
            if ('reason' in admission) {
              await db.query('ROLLBACK');
              return { status: 'rank_unavailable' as const, reason: admission.reason, cost };
            }
            const rankCost = { ...cost };
            const demand =
              admission.scoped && admission.terms
                ? JSON.stringify([
                    ...admission.terms.counts,
                    createHash('sha256').update(bytes).digest('hex'),
                    admission.terms.slot,
                  ])
                : undefined;
            const qualify = (store: CommandTransaction, meter: BindingCost) =>
              qualifyRankedBookOpen(
                store,
                meter,
                row.registration,
                attempt,
                result.bootstrap.consumer,
                admission.work,
                admission.scoped,
                demand,
              );
            const rank = await qualify(db, cost);
            const deadline = context.deadline;
            const rankedOpen = rank.unopened
              ? { rankedOwner: rank.rankedOwner }
              : rank.rankPending && admission.scoped && admission.retryPendingRank
                ? { retry: () => run({ deadline }, async (cost, store) => ({ ...(await qualify(store, cost)), cost })) }
                : undefined;
            if (!rankedOpen) {
              await db.query('ROLLBACK');
              return { status: 'rank_unavailable' as const, reason: 'observation_lost' as const, cost };
            }
            for (const key of Object.keys(rankCost) as (keyof BindingCost)[]) rankCost[key] = cost[key] - rankCost[key];
            const committed = await db.query('COMMIT');
            if (committed.command !== 'COMMIT') throw new BindingError('owner_unavailable');
            // The pending claim is still new. Its original registration and Source attachment
            // survive, but only a later successful native qualification can issue its PIT.
            return { ...result, cost, rankedOpen: { ...rankedOpen, cost: rankCost } };
          },
          { isUncertainSettledQueryError: () => true },
        );
      });
      if (opened.status === 'begun')
        for (const key of Object.keys(opened.cost) as (keyof BindingCost)[])
          opened.cost[key] -= opened.rankedOpen.cost[key];
      return opened;
    },
    async readDefinition(request, context) {
      if (!ownsSource(request.source)) return fail('source_missing');
      const id = request.id;
      return run(context, async (cost, db) => {
        const definition = await loadDefinition(id, db);
        freeze(definition);
        return { status: 'resolved' as const, definition, cost };
      });
    },
    async resolve(request, context) {
      const readOnly = request.readOnly === true;
      // Capture all caller data and constructor identity before the first suspension.
      let meaning: PublicFilterProjectionMeaning, capture: PublicSourceCaptureInput;
      if (!ownsSource(request.source)) return fail('source_missing');
      try {
        if (!hasPublicFilterMeaningShape(request.meaning)) return fail('binding_mismatch');
        const { digest, release } = request.meaning;
        meaning = hasVerifiedReleaseDigest(release, digest) ? { digest, release } : structuredClone(request.meaning);
        capture = structuredClone(request.capture);
        if (!hasPublicFilterMeaningShape(meaning) || Object.keys(meaning.release.types).length === 0)
          return fail('binding_mismatch');
      } catch {
        return fail('binding_mismatch');
      }
      return run(context, async (cost, db) => {
        const keys = ports.search.deriveDependencyKeys(meaning, capture);
        const encoded = encode(capture);
        if (Buffer.byteLength(encoded) > 1048576) throw new BindingError('binding_mismatch');
        const definitionInput = {
          route_digest: routeDigest,
          release_digest: meaning.digest,
          capture_digest: hash(encoded),
          capture: encoded,
          dependency_keys: [...keys],
          coverage_keys: [
            ...publicFilterCoverageKeys(keys, 'catalogueCoverage' in capture && capture.catalogueCoverage === true),
            ...('representation' in capture ? [PUBLIC_FILTER_ACCOUNT_DOMAIN] : []),
          ].sort(),
        };
        if (!readOnly && 'bookTypeList' in capture && capture.bookTypeList === true) {
          const plans = bookBindingStep(
            'definitions',
            binding,
            meaning.digest,
            encoded,
            context.deadline,
            { capture, meaning, definitionInput },
            async (members, deadline) => {
              const result = await run({ deadline }, async (cost, db) => {
                const release = await readRelease(db, meaning.digest);
                if (!release || !Object.keys(release.types).length) throw new BindingError('definition_missing');
                const inputs = members.map((m) =>
                  isDeepStrictEqual(m.meaning.release, release) ? m.definitionInput : null,
                );
                if (!inputs.some((i) => i !== null)) throw new BindingError('definition_missing');
                const source = (await nativeSourceQuery(db, registerSource, { route_digest: routeDigest }))[0];
                if (!source) throw new BindingError('owner_unavailable');
                const rows = await db.query<{ read_definition: string; capture_digest: string }>(
                  `WITH input AS (SELECT * FROM jsonb_to_recordset($1) i(capture_digest text,capture text,dependency_keys jsonb,coverage_keys text[])),
                 owner AS MATERIALIZED (SELECT s.* FROM semantic.public_filter_source s JOIN core.partition p USING(partition_no)
                   WHERE (s.partition_no,s.source_id,s.configuration)=(0,$2,$3) AND s.route_digest=$4
                     AND s.owner_epoch=p.epoch AND p.write_state='active'),
                 retained AS MATERIALIZED (
                   SELECT d.read_definition,d.capture_digest FROM owner s CROSS JOIN input i JOIN semantic.public_filter_read_definition d
                     ON d.partition_no=0 AND d.release_digest=$5 AND d.capture_digest=i.capture_digest AND d.capture=i.capture
                       AND d.dependency_keys=i.dependency_keys AND d.coverage_keys=i.coverage_keys
                   WHERE (d.source_id,d.configuration)=(s.source_id,s.configuration) FOR SHARE OF d),
                 added AS (
                   INSERT INTO semantic.public_filter_read_definition
                     (partition_no,source_id,configuration,release_digest,capture_digest,capture,dependency_keys,coverage_keys)
                   SELECT 0,s.source_id,s.configuration,$5,i.capture_digest,i.capture,i.dependency_keys,i.coverage_keys FROM owner s CROSS JOIN input i
                   WHERE NOT EXISTS (SELECT 1 FROM retained r WHERE r.capture_digest=i.capture_digest) ORDER BY i.capture_digest
                   ON CONFLICT(partition_no,source_id,configuration,release_digest,capture_digest) DO UPDATE
                     SET coverage_keys=EXCLUDED.coverage_keys WHERE public_filter_read_definition.capture=EXCLUDED.capture
                       AND public_filter_read_definition.dependency_keys=EXCLUDED.dependency_keys RETURNING read_definition,capture_digest)
                 SELECT * FROM retained UNION ALL SELECT * FROM added`,
                  [
                    JSON.stringify(inputs.filter((i) => i !== null)),
                    source.source_id,
                    source.configuration,
                    routeDigest,
                    meaning.digest,
                  ],
                );
                const ids = new Map(rows.rows.map((r) => [r.capture_digest, r.read_definition]));
                return {
                  cost,
                  definitions: inputs.map((i, index) => {
                    if (!i) return 'definition_missing' as const;
                    const readDefinition = ids.get(i.capture_digest);
                    if (!readDefinition) return 'configuration_changed' as const;
                    const definition: PublicFilterSourceDefinition = {
                      source: {
                        id: source.source_id,
                        partition: 0,
                        epoch: source.owner_epoch,
                        configuration: source.configuration,
                      },
                      readDefinition,
                      meaning: members[index]!.meaning,
                      capture: members[index]!.capture,
                      dependencyKeys: i.dependency_keys,
                    };
                    freeze(definition);
                    resolvedDefinitions.add(definition);
                    return definition;
                  }),
                };
              });
              return members.map((_, index) => {
                const cost = bookCostShare(result.cost, index, members.length);
                if (!('definitions' in result)) return { ...result, cost };
                const definition = result.definitions[index]!;
                return typeof definition === 'string'
                  ? fail(definition, cost)
                  : { status: 'resolved' as const, definition, cost };
              });
            },
          );
          if (plans) return plans;
        }
        const observed = await nativeSourceQuery(db, lookupDefinition, definitionInput);
        // An active Source can witness base custody even for a new capture. Copied
        // releases and composite meanings still go through the release owner.
        const release =
          observed?.base_present && hasVerifiedReleaseDigest(meaning.release, meaning.digest)
            ? meaning.release
            : await readRelease(db, meaning.digest);
        if (!release || !isDeepStrictEqual(release, meaning.release) || Object.keys(release.types).length === 0)
          throw new BindingError('definition_missing');
        if (observed?.read_definition != null) {
          const { capture: storedCapture, dependency_keys: storedKeys } = observed;
          if (storedCapture === null || storedKeys === null) throw new BindingError('binding_mismatch');
          const definition = restoreDefinition(
            observed.read_definition,
            {
              ...observed,
              release_digest: meaning.digest,
              capture: storedCapture,
              dependency_keys: storedKeys,
            },
            release,
            ports.search,
            {
              capture,
              dependencyKeys: keys,
            },
          );
          freeze(definition);
          if (!readOnly) resolvedDefinitions.add(definition);
          return { status: 'resolved' as const, definition, cost };
        }
        if (readOnly) throw new BindingError('definition_missing');
        const define = async ({ source_id, configuration }: { source_id: string; configuration: string }) =>
          (await nativeSourceQuery(db, defineSource, { ...definitionInput, source_id, configuration }))[0];
        let definition = observed && (await define(observed));
        if (!definition) {
          // The guarded define can refuse a moved owner. Resolve it through the
          // original native registration path only after a definite miss.
          const source = (await nativeSourceQuery(db, registerSource, { route_digest: routeDigest }))[0];
          if (!source) throw new BindingError('owner_unavailable');
          definition = await define(source);
        }
        if (!definition) throw new BindingError('configuration_changed');
        const native = await loadDefinition(definition, db);
        freeze(native);
        resolvedDefinitions.add(native);
        return { status: 'resolved' as const, definition: native, cost };
      });
    },
    join: (request, context) => joinNative(request, context),
  };
  type CaptureMember = { bootstrap: string; definition: string; request_key: string; consumer: string };
  type BookCutReply = {
    bootstrap: string | null;
    awaiting: boolean | null;
    withdrawalGate: string | null;
    row?: BootstrapRow | undefined;
  };
  type BookCutGroup = {
    member: CaptureMember;
    cost: BindingCost;
    capture: (members: CaptureMember[]) => Promise<
      | {
          rows: readonly (BookCutReply & { definition: string | null })[];
          cost: BindingCost;
        }
      | PublicFilterBindingFailure
    >;
    answer: PromiseWithResolvers<BookCutReply>;
  };
  async function beginRetained(
    request: Parameters<PublicFilterSourceBootstrapBinding['begin']>[0] &
      Readonly<{
        /** A missing fixed asset registration still permits the visitor's own original. */
        assetRegistration?: string | null;
        bookRegistrationReplay?: SourceBindingBookRegistrationReplay;
        rankedBookWorkParts?: RankedBookWorkParts;
        reserveFacet?: ReserveFacet;
      }>,
    context: PublicFilterConsumerContext,
    existing?: Awaited<ReturnType<typeof loadBootstrap>> & {
      enrollmentRegistration?: { partition: number; id: string };
      receiptPageOnly?: true;
    },
    inputLimit = preparationInputLimit,
    usePublishedCoverage: false | PublishedCoverageMode = false,
    definition?: PublicFilterSourceDefinition,
    collect?: (item: BookCutGroup) => void,
    bookRegistration?: Awaited<ReturnType<typeof ports.search.readGenerationPublicationCustody>>,
    namedAttachment?: CutWitness & { bootstrap: string },
  ): Promise<NativePublicFilterPreparation> {
    const deadline = context.deadline;
    let capture: PublicSourceCaptureInput, consumer: PublicFilterConsumer;
    const snapshot = request.snapshot;
    try {
      capture = structuredClone(request.capture);
      consumer = structuredClone(request.consumer);
      ports.search.catalogue(consumer, 'representation' in capture);
    } catch {
      return fail('binding_mismatch');
    }
    if (snapshot !== 'pit' && snapshot !== 'prepared') return fail('binding_mismatch');
    const discoveryBook =
      'representation' in capture &&
      (usePublishedCoverage === 'discovery-book-pit' || usePublishedCoverage === 'discovery-book-attach-only');
    const known = existing?.definition ?? definition;
    if (
      definition &&
      (!resolvedDefinitions.has(definition) ||
        !ownsSource(request.source) ||
        !isDeepStrictEqual(definition.meaning, request.meaning) ||
        !isDeepStrictEqual(definition.capture, capture))
    )
      return fail('binding_mismatch');
    const resolved = known
      ? { status: 'resolved' as const, definition: known, cost: publicFilterBindingCost() }
      : await binding.resolve({ source: request.source, meaning: request.meaning, capture }, { deadline });
    if (resolved.status !== 'resolved') return resolved;
    readers.set(resolved.definition.source.id, request.source);
    return run({ deadline }, async (cost, db) => {
      addCost(cost, resolved.cost);
      const replay = discoveryBook && !existing && definition ? request.bookRegistrationReplay : undefined;
      if (replay && replay.registration.partition !== 0) throw new BindingError('binding_mismatch');
      const retained = replay
        ? ports.search.decodeState<{ digest: string; data: SourceBindingRetainedDefinition }>(
            replay.registeredDefinition,
          )
        : undefined;
      if (retained && retained.digest !== hash(ports.search.encodeState(retained.data)))
        throw new BindingError('binding_mismatch');
      // A new cut depends on the physical registration. Its earlier pages may have expired.
      // Recovery below the binding resolves observations by their original bootstrap.
      const registration =
        bookRegistration ??
        (replay && retained && { ...replay, definition: retained.data, cost: publicFilterBindingCost() }) ??
        (await ports.search.readGenerationPublicationCustody(
          pool,
          consumer,
          0,
          { deadline },
          undefined,
          discoveryBook && !existing ? 'discovery-book-registration' : 'registration',
        ));
      addCost(cost, registration.cost);
      if (!('definition' in registration)) return { ...registration, cost };
      if (
        existing?.enrollmentRegistration &&
        !isDeepStrictEqual(existing.enrollmentRegistration, registration.registration)
      )
        throw new BindingError('binding_mismatch');
      // The named attachment's definition and registration were compared before
      // the handoff from beginBookRequest. Other callers still prove that pair here.
      if (!namedAttachment) requireSameDefinition(resolved.definition, registration.definition);
      if (
        consumer.readDefinition !== resolved.definition.readDefinition ||
        consumer.meaningDigest !== resolved.definition.meaning.digest
      )
        throw new BindingError('binding_mismatch');
      if (
        existing &&
        (encode(existing.bootstrap.consumer) !== encode(consumer) ||
          existing.bootstrap.snapshot !== snapshot ||
          (existing.row.state !== 'capturing' && existing.row.state !== 'begun'))
      )
        throw new BindingError('binding_mismatch');
      const displaced = !existing && usePublishedCoverage === 'reconcile' ? bookProjectionRenewal() : undefined;
      if (
        displaced &&
        (displaced.pool !== pool ||
          !isDeepStrictEqual(consumer, displaced.consumer) ||
          !('representation' in capture) ||
          !capture.populationCoverage ||
          snapshot !== 'pit')
      )
        throw new BindingError('binding_mismatch');
      if (usePublishedCoverage && !existing && !displaced) {
        const mixed = 'representation' in capture;
        const supplement = mixed ? 0 : cataloguePropertyProofPoints(resolved.definition.dependencyKeys);
        const assets = request.assetRegistration !== undefined;
        const assetEnrollment = assets && usePublishedCoverage === 'reconcile';
        if (
          assets &&
          (!mixed || snapshot !== 'pit' || (!assetEnrollment && usePublishedCoverage !== 'independent-pit'))
        )
          throw new BindingError('binding_mismatch');
        if (mixed && !assets && usePublishedCoverage === 'reconcile') {
          // A settled home zero can outlive a later Account enqueue or a
          // selected statement change. Pending originals still own their ACKs.
          const covered = await db.query(mixedReconciliation, [
            consumer.physicalTarget,
            consumer.incarnation,
            resolved.definition.readDefinition,
            ports.search.encodeConsumer(consumer),
          ]);
          if (covered.rowCount) throw new BindingError('owner_unavailable');
        }
        const bookList = !mixed && snapshot === 'pit' && 'bookTypeList' in capture && capture.bookTypeList === true;
        const independent =
          (usePublishedCoverage === 'independent-pit' || discoveryBook) &&
          snapshot === 'pit' &&
          !bookList &&
          (!mixed || registration.registeredDefinition !== undefined);
        if (discoveryBook && !independent) throw new BindingError('owner_unavailable');
        if (assets && !assetEnrollment && !independent) throw new BindingError('owner_unavailable');
        const coverage = assets
          ? `(${assetAttachment()}) asset`
          : mixed
            ? independent
              ? 'semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$12)'
              : 'semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$10)'
            : 'semantic.public_filter_published_coverage($1,$2,$3,NULL,$4::text[])';
        const withdrawals = bookList
          ? `(SELECT proof.book_withdrawals FROM (
                SELECT cut.book_withdrawals FROM semantic.public_filter_bootstrap cut
                WHERE cut.coverage_publication=parent.job AND cut.coverage_generation=parent.generation
                  AND cut.book_withdrawals IS NOT NULL LIMIT 1
              ) proof WHERE NOT EXISTS (
                SELECT 1 FROM jsonb_array_elements(proof.book_withdrawals) w
                LEFT JOIN semantic.subject s ON (s.route,s.subject_id)=((w->>'route')::integer,(w->>'id')::uuid)
                WHERE s.visibility IS DISTINCT FROM w->>'visibility'
                  OR s.security_revision::text IS DISTINCT FROM w->>'revision'
              ))`
          : 'NULL::jsonb';
        const newId = namedAttachment?.bootstrap ?? randomUUID();
        const attachedCut = async (
          id: string,
          row?: CutWitness,
          withdrawnDiscoveryBooks?: readonly string[],
          attachedRank?: RankedBookOpen,
          originalOpening?: string | null,
        ) => {
          const locator = '0:' + id;
          const cut = row
            ? materializeBootstrap(locator, row, resolved.definition)
            : await loadBootstrap(locator, db, resolved.definition);
          const bootstrap = cut.bootstrap;
          // A conflict can return an earlier begun cut with an uncertain PIT.
          // Only the UUID inserted by THIS invocation may take the fresh path.
          if (
            (mixed && !independent) ||
            snapshot !== 'pit' ||
            id !== newId ||
            cut.row.state !== 'begun' ||
            cut.row.queried !== null
          )
            return { status: 'begun' as const, bootstrap, cost };
          // The insert recorded native_snapshot before this invocation could dispatch a PIT.
          // An uncertain or recovered opening cannot carry that receipt into another page.
          const retainOpening = (observation: string) => {
            if (originalOpening && cut.row.withdrawal_digest === null)
              retainOriginalOpening(context, { pool, bootstrap: id, observation, cut: originalOpening });
          };
          freeze(bootstrap);
          const definitionPayload = registration.registeredDefinition;
          const scopedWithdrawal = mixed && cut.row.withdrawal_digest !== null;
          const receiptCost = scopedWithdrawal ? DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS : 0;
          const bookAdoption: FreshPitBookAdoption | undefined =
            independent &&
            bootstrap.bookRequest &&
            !scopedWithdrawal &&
            definitionPayload !== undefined &&
            cut.row.coverage_publication !== null &&
            cut.row.coverage_generation !== null
              ? {
                  binding: {
                    source_consumer: encode(bootstrap.consumer),
                    read_definition: bootstrap.definition.readDefinition,
                    publication: cut.row.coverage_publication,
                    generation: cut.row.coverage_generation,
                    release_digest: bootstrap.definition.meaning.digest,
                    capture: encode(bootstrap.definition.capture),
                    dependency_keys: bootstrap.definition.dependencyKeys,
                    route_digest: routeDigest,
                    source_id: bootstrap.definition.source.id,
                    configuration: bootstrap.definition.source.configuration,
                    registered_definition: definitionPayload,
                  },
                  async start(queried, context, plan) {
                    const q = structuredClone(queried);
                    if (
                      context.deadline !== deadline ||
                      !ports.search.coverageRoleClient?.(context, pool, 'READ COMMITTED') ||
                      !ports.search.coverageStart(context) ||
                      q.snapshot.kind !== 'pit' ||
                      q.snapshot.observation !== bootstrap.id ||
                      !isDeepStrictEqual(q.consumer, bootstrap.consumer)
                    )
                      throw new BindingError('binding_mismatch');
                    // Retention installed the original. A fresh START must still
                    // qualify current coverage before the transaction commits.
                    retainCleanDiscoveryResume(context, {
                      pool,
                      queried: ports.search.encodeState(q),
                      bootstrap: id,
                      namedOpening: true,
                      plan,
                    });
                    return readPublicFilterPopulation(
                      pool,
                      nativeRouting,
                      { kind: 'population', queried: q, start: null, context },
                      ports.search,
                      ports.access,
                    );
                  },
                }
              : undefined;
          const transfer: FreshPitTransfer = async (queried, previousWork, adoptedWork, page) => {
            const q = structuredClone(queried);
            const client = page && ports.search.coverageRoleClient?.(page.context, pool, 'REPEATABLE READ');
            const pageId = page && ports.search.coverageStart(page.context);
            if (page && (!mixed || !client || !pageId || page.context.deadline !== deadline))
              return fail('binding_mismatch');
            const settled = await run({ deadline }, async (cost, store) => {
              if (
                q.snapshot.kind !== 'pit' ||
                q.snapshot.observation !== bootstrap.id ||
                !isDeepStrictEqual(q.consumer, bootstrap.consumer)
              )
                throw new BindingError('binding_mismatch');
              // The new UUID belongs to this invocation. Validate the current population and the
              // stored bytes from both owners before handing this exact physical receipt to its page.
              const query = {
                name: page
                  ? scopedWithdrawal
                    ? 'semantic_discovery_book_withdrawal_page_handoff_v2'
                    : 'semantic_discovery_book_clean_page_handoff_v1'
                  : scopedWithdrawal
                    ? 'semantic_discovery_book_withdrawal_pit_handoff_v6'
                    : supplement
                      ? `semantic_fresh_property_pit_handoff_v1_${supplement}`
                      : 'semantic_fresh_serving_pit_handoff_v5',
                text: scopedWithdrawal
                  ? (page ? handoffDiscoveryBookPitForPage : handoffDiscoveryBookPit).replace(
                      '25:47:3',
                      `${25 + receiptCost}:${47 + receiptCost}:3`,
                    )
                  : page
                    ? handoffCleanDiscoveryBookPitForPage
                    : supplement
                      ? handoffServingPit.replace('25:47:3', `${25 + supplement}:${47 + supplement}:3`)
                      : handoffServingPit,
                values: [
                  id,
                  registration.registration.id,
                  q.snapshot.observation,
                  Date.now(),
                  previousWork,
                  adoptedWork,
                  ports.search.encodeState(q),
                  ports.search.encodeState(bootstrap.covered),
                  encode(bootstrap.consumer),
                  bootstrap.definition.readDefinition,
                  cut.row.coverage_publication,
                  cut.row.coverage_generation,
                  bootstrap.definition.meaning.digest,
                  encode(bootstrap.definition.capture),
                  JSON.stringify(bootstrap.definition.dependencyKeys),
                  routeDigest,
                  bootstrap.definition.source.id,
                  bootstrap.definition.source.configuration,
                  bootstrap.consumer.physicalTarget,
                  ports.search.encodeConsumer(bootstrap.consumer),
                  definitionPayload,
                  bootstrap.consumer.incarnation,
                  [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
                ],
              };
              type HandoffRow = { bootstrap: string; tag_change_keys: number | null; proof?: string };
              const result = client
                ? await measureSourceQuery(cost, query.text, query.values, () => client.query<HandoffRow>(query))
                : await store.query<HandoffRow>(query);
              return {
                transferred: result.rowCount === 1 && result.rows[0]?.bootstrap === id,
                tagChangeKeys: result.rows[0]?.tag_change_keys,
                proof: result.rows[0]?.proof,
                cost,
              };
            });
            if (!('transferred' in settled)) return settled;
            if (settled.transferred) retainOpening(q.snapshot.observation);
            // Only a confirmed handoff settles the unused part of the bounded
            // tag-journal reservation and the reused active owner point.
            // Refusals and uncertain writes keep the original charge.
            const unused =
              scopedWithdrawal && settled.transferred
                ? receiptCost - discoveryBookWithdrawalCurrentKeys(settled.tagChangeKeys) + 1
                : 0;
            const handoff = {
              transferred: settled.transferred,
              cost: {
                ...settled.cost,
                inputKeys: settled.cost.inputKeys - unused,
                dependencyPoints: settled.cost.dependencyPoints - unused,
                rows: settled.cost.rows - unused,
              },
            };
            if (!page || !client || !pageId || !handoff.transferred) return handoff;
            if (!settled.proof) return handoff;
            await page.plan(handoff.cost);
            return {
              ...handoff,
              started: await readHandedOffDiscoveryStart(
                pool,
                nativeRouting,
                { kind: 'population', queried: q, start: null, context: page.context },
                ports.search,
                ports.access,
                { client, pageId, proof: settled.proof },
              ),
            };
          };
          return {
            status: 'begun' as const,
            bootstrap,
            cost,
            freshPit: {
              ...(independent
                ? { independent: true as const, ...(definitionPayload === undefined ? {} : { transfer }) }
                : {}),
              ...(bookAdoption && { bookAdoption }),
              ...(withdrawnDiscoveryBooks === undefined ? {} : { withdrawnDiscoveryBooks }),
              ...(attachedRank && { attachedRank }),
              unopened(initialWork?: string, rankedBook?: true | 'scoped') {
                // Recheck under the actual Search registration claim. A competing
                // opener can complete between cut insertion and claim acquisition.
                return run({ deadline }, async (cost, store) => {
                  if (independent) {
                    if (rankedBook)
                      return {
                        ...(await qualifyRankedBookOpen(
                          store,
                          cost,
                          registration.registration.id,
                          id,
                          bootstrap.consumer,
                          initialWork,
                          rankedBook === 'scoped',
                        )),
                        cost,
                      };
                    const values = [
                      registration.registration.id,
                      id,
                      encode(bootstrap.consumer),
                      Date.now(),
                      ports.search.encodeConsumer(bootstrap.consumer),
                      bootstrap.consumer.incarnation,
                      initialWork ?? null,
                    ];
                    const opened = await store.query({
                      name: 'semantic_open_serving_pit_claim_v1',
                      text: `/* semantic.native-keyed:5:12:1 */
                       UPDATE search.public_filter_pit_claim c SET state='opening',consumer_work=coalesce($7::text,c.consumer_work)
                       FROM semantic.public_filter_bootstrap b JOIN core.partition p USING(partition_no),
                         search.public_filter_registration r JOIN search.public_filter_target t USING(partition_no,physical_target)
                       WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,$2)
                         AND (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap) AND b.state='begun' AND b.queried IS NULL
                         AND b.coverage_publication IS NOT NULL AND b.snapshot_kind='pit' AND b.consumer=$3
                         AND p.epoch=b.owner_epoch AND p.write_state='active' AND c.state='new'
                         AND c.deadline>$4 AND (($7::text IS NOT NULL AND c.consumer_work IS NULL)
                           OR ($7::text IS NULL AND c.consumer_work IS NOT NULL))
                         AND (r.partition_no,r.id)=(c.partition_no,c.registration) AND r.state='active'
                         AND r.consumer=$5 AND t.incarnation=$6 RETURNING c.bootstrap`,
                      values,
                    });
                    return { unopened: opened.rowCount === 1, cost };
                  }
                  const batch =
                    bookList &&
                    bookBindingStep(
                      'unopened',
                      binding,
                      bootstrap.consumer.physicalTarget,
                      id,
                      deadline,
                      {
                        id,
                        registration: registration.registration.id,
                        locator: bootstrap.id,
                        consumer: ports.search.encodeConsumer(bootstrap.consumer),
                        covered: ports.search.encodeState(bootstrap.covered),
                      },
                      async (members, until) => {
                        const result = await run({ deadline: until }, async (shared, db) => {
                          const rows = await db.query<{ id: string }>(
                            `/* semantic.native-keyed:${members.length * 4}:${members.length * 9} */
                           SELECT i.id FROM jsonb_to_recordset($1) i(id uuid,registration text,locator text,consumer text,covered text)
                           JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,i.id)
                           JOIN core.partition p ON p.partition_no=b.partition_no AND p.write_state='active' AND p.epoch=b.owner_epoch
                           JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(b.partition_no,i.registration)
                           WHERE b.state='begun' AND b.queried IS NULL AND r.state='active' AND r.consumer_bootstrap=i.locator AND r.consumer=i.consumer
                             AND NOT EXISTS (SELECT 1 FROM search.public_filter_observation o WHERE (o.partition_no,o.registration)=(0,r.id)
                               AND o.state='open' AND o.prepared_build IS NULL AND md5(o.covered)=md5(i.covered) AND o.covered=i.covered)`,
                            [JSON.stringify(members)],
                          );
                          return { ids: new Set(rows.rows.map((r) => r.id)), cost: shared };
                        });
                        return members.map((m, i) => {
                          const cost = bookCostShare(result.cost, i, members.length);
                          return 'ids' in result ? { unopened: result.ids.has(m.id), cost } : { ...result, cost };
                        });
                      },
                    );
                  if (batch) return batch;
                  const result = await store.query(
                    `/* semantic.native-keyed:4:9 */
                    SELECT b.bootstrap FROM semantic.public_filter_bootstrap b
                    JOIN core.partition p ON p.partition_no=b.partition_no AND p.write_state='active' AND p.epoch=b.owner_epoch
                    JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(b.partition_no,$2)
                    WHERE (b.partition_no,b.bootstrap)=(0,$1) AND b.state='begun' AND b.queried IS NULL
                      AND r.state='active' AND r.consumer_bootstrap=$3 AND r.consumer=$4
                      AND NOT EXISTS (SELECT 1 FROM search.public_filter_observation o
                        WHERE (o.partition_no,o.registration)=(0,r.id) AND o.state='open'
                          AND md5(o.covered)=md5($5) AND o.covered=$5)`,
                    [
                      id,
                      registration.registration.id,
                      bootstrap.id,
                      ports.search.encodeConsumer(bootstrap.consumer),
                      ports.search.encodeState(bootstrap.covered),
                    ],
                  );
                  return { unopened: result.rowCount === 1, cost };
                });
              },
              adopt(queried: PublicFilterQueriedObservation) {
                const q = structuredClone(queried);
                return run({ deadline }, async (adoptionCost, store) => {
                  if (q.snapshot.kind !== 'pit' || !isDeepStrictEqual(q.consumer, bootstrap.consumer))
                    throw new BindingError('binding_mismatch');
                  const definitionPayload = registration.registeredDefinition;
                  const batch =
                    bookList &&
                    definitionPayload !== undefined &&
                    bookBindingStep(
                      'adopt',
                      binding,
                      JSON.stringify([q.consumer.physicalTarget, q.consumer.incarnation, q.consumer.meaningDigest]),
                      id,
                      deadline,
                      {
                        id,
                        registration: registration.registration.id,
                        definition: definitionPayload,
                        observation: q.snapshot.observation,
                        queried: ports.search.encodeState(q),
                        covered: ports.search.encodeState(bootstrap.covered),
                      },
                      async (members, until) => {
                        const result = await run({ deadline: until }, async (shared, db) => {
                          // Compare the retained custody bytes and install the Source adoption in the same statement.
                          const rows = await db.query<{ id: string }>(
                            `/* semantic.native-keyed:${members.length * 5 + 2}:${members.length * 11 + 2}:${members.length} */
                          WITH admitted AS MATERIALIZED (
                            SELECT i.* FROM jsonb_to_recordset($1) i(id uuid,registration text,definition text,observation text,queried text,covered text)
                            JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,i.observation)
                            JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
                            JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
                            WHERE r.id=i.registration AND r.state='active' AND r.definition=i.definition AND r.physical_target=$2 AND t.incarnation=$3
                              AND o.state='open' AND o.queried=i.queried AND o.covered=i.covered AND o.expires_at>$4
                              AND (EXISTS (SELECT 1 FROM semantic.definition_release WHERE route=0 AND digest=$5)
                                OR EXISTS (SELECT 1 FROM semantic.release_composite WHERE digest=$5)))
                          UPDATE semantic.public_filter_bootstrap b SET state='adopted',queried=i.observation
                          FROM admitted i, core.partition p WHERE (b.partition_no,b.bootstrap)=(0,i.id)
                            AND p.partition_no=0 AND p.write_state='active' AND p.epoch=b.owner_epoch
                            AND (b.state='begun' OR (b.state='adopted' AND b.queried=i.observation)) RETURNING b.bootstrap AS id`,
                            [
                              JSON.stringify(members),
                              q.consumer.physicalTarget,
                              q.consumer.incarnation,
                              Date.now(),
                              q.consumer.meaningDigest,
                            ],
                          );
                          return { ids: new Set(rows.rows.map((r) => r.id)), cost: shared };
                        });
                        return members.map((m, i) => {
                          const cost = bookCostShare(result.cost, i, members.length);
                          return 'ids' in result ? { adopted: result.ids.has(m.id), cost } : { ...result, cost };
                        });
                      },
                    );
                  if (batch) {
                    const result = await batch;
                    addCost(adoptionCost, result.cost);
                    if ('reason' in result) return { ...result, cost: adoptionCost };
                    if (result.adopted) {
                      retainOpening(q.snapshot.observation);
                      return { status: 'adopted' as const, bootstrap, queried: q, cost: adoptionCost };
                    }
                    // Resolve a legacy payload or concurrent loss through the original custody error mapping.
                  }
                  const retained = await ports.search.readConsumerCustody(pool, { queried: q }, { deadline });
                  addCost(adoptionCost, retained.cost);
                  if (retained.status !== 'found') return { ...retained, cost: adoptionCost };
                  requireSameDefinition(bootstrap.definition, retained.definition);
                  if (
                    !isDeepStrictEqual(retained.queried, q) ||
                    !isDeepStrictEqual(q.consumer, bootstrap.consumer) ||
                    q.snapshot.kind !== 'pit' ||
                    !isDeepStrictEqual(retained.covered, bootstrap.covered)
                  )
                    throw new BindingError('binding_mismatch');
                  const adopted = await nativeSourceQuery(store, adoptBootstrap, {
                    bootstrap: id,
                    observation: q.snapshot.observation,
                  });
                  if (!adopted) throw new BindingError('binding_mismatch');
                  retainOpening(q.snapshot.observation);
                  return { status: 'adopted' as const, bootstrap, queried: q, cost: adoptionCost };
                });
              },
            },
          };
        };
        if (namedAttachment) return attachedCut(namedAttachment.bootstrap, namedAttachment);
        const member = {
          bootstrap: newId,
          definition: resolved.definition.readDefinition,
          request_key: hash(encode({ consumer, snapshot })),
          consumer: encode(consumer),
        };
        const captureInputs = {
          target: consumer.physicalTarget,
          incarnation: consumer.incarnation,
          definition: member.definition,
          text_keys: [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
          owner_epoch: resolved.definition.source.epoch,
        };
        if (assetEnrollment) {
          // A worker can only renew its own original. It never attaches a visitor's registration.
          if (request.assetRegistration !== registration.registration.id) throw new BindingError('binding_mismatch');
          if (inputLimit - cost.inputKeys < assetProbeInputs) throw new BindingError('owner_unavailable');
          const current = await db.query(`/* semantic.native-keyed:24:${assetProbeInputs} */\n${assetCoverage}`, [
            consumer.physicalTarget,
            consumer.incarnation,
            resolved.definition.readDefinition,
            ports.search.encodeConsumer(consumer),
            [registration.registration.id],
          ]);
          if (current.rowCount) throw new BindingError('owner_unavailable');
        } else if (collect && bookList) {
          // The group can spend the full bounded withdrawal proof. A failed
          // or missing attachment remains charged and proceeds to ordinary recovery.
          if (inputLimit - cost.inputKeys < 210 + 2) throw new BookWithdrawalRefused('withdrawal_input_budget');
          const answer = Promise.withResolvers<BookCutReply>();
          collect({
            member,
            cost,
            answer,
            capture: (members) =>
              run({ deadline }, async (shared, store) => {
                try {
                  const rows = await nativeSourceQuery(store, captureBookWithdrawals, { ...captureInputs, members });
                  return {
                    rows: rows.map(({ definition, bootstrap, awaiting, retained, withdrawal_gate }) => ({
                      definition,
                      bootstrap,
                      awaiting,
                      withdrawalGate: withdrawal_gate,
                      row: bootstrap ? (retained as BootstrapRow) : undefined,
                    })),
                    cost: shared,
                  };
                } catch {
                  return fail(Date.now() >= deadline ? 'deadline' : 'owner_unavailable', shared);
                }
              }),
          });
          const captured = await answer.promise;
          if (captured.bootstrap) return attachedCut(captured.bootstrap, captured.row);
          if (captured.awaiting) throw new BookWithdrawalRefused(captured.withdrawalGate ?? 'owner_unavailable');
        } else {
          const bookFilter =
            'representation' in resolved.definition.capture ? resolved.definition.capture.filterDocument : undefined;
          const captureWithdrawal = async (ready: boolean, preferred = false) => {
            // The existing guest visit now compares the definition. Also price
            // the current target and competing active registration lookup.
            const points = discoveryBookWithdrawalCaptureCost(bookFilter, ready) + 2;
            if (inputLimit - cost.inputKeys < points + 3) {
              if (preferred) return;
              throw new BindingError('owner_unavailable');
            }
            const query = ready ? captureDiscoveryBookWithdrawalsOnReadyPlacement : captureDiscoveryBookWithdrawals;
            const [delta] = (
              await db.query<
                CutWitness & {
                  bootstrap: string | null;
                  status: 'unclassified' | 'awaiting' | 'settled';
                  withdrawn_ids: string[];
                }
              >({
                name: `semantic_capture_discovery_book_withdrawals_v6_${ready ? 'ready' : 'direct'}_${points}`,
                text: `/* semantic.native-keyed:${points}:${points + 3}:2 */\n${query}`,
                values: [
                  consumer.physicalTarget,
                  consumer.incarnation,
                  resolved.definition.readDefinition,
                  ports.search.encodeConsumer(consumer),
                  newId,
                  encode(consumer),
                  resolved.definition.source.epoch,
                  registration.registration.id,
                  deadline,
                  registration.registeredDefinition,
                ],
              })
            ).rows;
            return { delta };
          };
          // A ready hint can make the ordinary clean attachment miss avoidable.
          // The same capture statement verifies the copy, viewer scope and placement.
          const preferred =
            discoveryBook && registration.bookWithdrawalReadyPlacement === true
              ? await captureWithdrawal(true, true)
              : undefined;
          if (preferred?.delta?.bootstrap)
            return attachedCut(preferred.delta.bootstrap, preferred.delta, preferred.delta.withdrawn_ids);
          const workParts =
            discoveryBook && inputLimit - cost.inputKeys >= bookAttachKeys + scopedBookRankClaimKeys
              ? request.rankedBookWorkParts?.('0:' + newId)
              : undefined;
          const attachment = discoveryBook
            ? discoveryBookAttachment(
                {
                  target: consumer.physicalTarget,
                  incarnation: consumer.incarnation,
                  definition: resolved.definition.readDefinition,
                  text_keys: [],
                  bootstrap: newId,
                  request_key: 'pit:' + newId,
                  consumer: encode(consumer),
                  snapshot,
                  epoch: resolved.definition.source.epoch,
                  registration: registration.registration.id,
                  deadline,
                  search_consumer: ports.search.encodeConsumer(consumer),
                  registered_definition: registration.registeredDefinition!,
                },
                workParts,
              )
            : undefined;
          if (assets && inputLimit - cost.inputKeys < assetAttachmentInputs) throw new BindingError('owner_unavailable');
          const ordinaryOpening =
            snapshot === 'pit' &&
            !discoveryBook &&
            !assets &&
            !('purpose' in capture) &&
            capture.after === undefined &&
            (mixed
              ? independent
              : bookList &&
                capture.sort === 'name' &&
                !capture.text &&
                isDeepStrictEqual(capture.filterDocument, { type: { in: ['schema:Book'] } }));
          // The two extra points are the local database identity and restore generation.
          const lineage = ordinaryOpening ? `,(${originalOpeningSql()}) AS original_opening` : '';
          const footprint = assets
            ? `48:${assetAttachmentInputs}:2`
            : independent
              ? ordinaryOpening
                ? '23:32:2'
                : `${21 + supplement}:${30 + supplement}:2`
              : bookList
                ? ordinaryOpening
                  ? '38:54:1'
                  : '36:52:1'
                : `${18 + supplement}:${24 + supplement}:1`;
          const statement = {
            name: workParts
              ? 'semantic_attach_ranked_discovery_book_pit_v2'
              : discoveryBook
                ? 'semantic_attach_discovery_book_request_pit_v4'
                : independent
                  ? mixed
                    ? assets
                      ? 'semantic_attach_asset_request_pit_v2'
                      : ordinaryOpening
                        ? 'semantic_attach_mixed_opening_v1'
                        : 'semantic_attach_mixed_request_pit_v1'
                    : supplement
                      ? `semantic_attach_property_request_pit_v1_${supplement}`
                      : 'semantic_attach_request_pit_v3'
                  : mixed
                    ? 'semantic_attach_mixed_coverage_v1'
                    : bookList
                      ? ordinaryOpening
                        ? 'semantic_attach_book_opening_v1'
                        : 'semantic_attach_book_coverage_v1'
                      : supplement
                        ? `semantic_attach_property_coverage_v1_${supplement}`
                        : 'semantic_attach_subject_coverage_v1',
            text: attachment
              ? `/* semantic.native-keyed:${workParts ? `${bookAttachPoints + scopedBookRankClaimPoints}:${bookAttachKeys + scopedBookRankClaimKeys}:3` : `${bookAttachPoints}:${bookAttachKeys}:2`} */\n${attachment.text}`
              : `/* semantic.native-keyed:${footprint} */
           WITH parent AS MATERIALIZED (
             SELECT * FROM ${coverage}
           ), cut AS MATERIALIZED (SELECT parent.*, ${withdrawals} AS withdrawals FROM parent)${independent ? ', attached AS (' : ''}
           INSERT INTO semantic.public_filter_bootstrap
             (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
              owner_epoch,source_position,state,coverage_generation,coverage_publication,book_withdrawals)
           SELECT 0,$5,$3,$6::text||':'||parent.job::text${!mixed ? "||':'||parent.generation::text" : ''},$7,$8,pg_current_snapshot(),
                  p.epoch,p.position,'begun',parent.generation,parent.job,parent.withdrawals
           FROM cut parent JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=$9
           WHERE NOT EXISTS (
             SELECT 1 FROM semantic.public_filter_effective_homes(parent.registration,parent.bootstrap,NULL,${bookList ? '9' : '1'}) h
               ${bookList ? 'WHERE semantic.public_filter_book_withdrawal_covers(h,parent.bootstrap,parent.withdrawals) IS NOT TRUE' : ''}
           ) AND NOT EXISTS (
             SELECT 1 FROM semantic.public_filter_privacy_pending k
             WHERE k.live AND k.input_key=ANY(parent.coverage_keys || $4::text[])
           ) AND NOT EXISTS (
             SELECT 1 FROM semantic.public_filter_privacy_head h WHERE h.population_fenced
           )
           ON CONFLICT(partition_no,request_key) WHERE state='begun' AND coverage_publication IS NOT NULL
           DO UPDATE SET request_key=EXCLUDED.request_key RETURNING bootstrap${
             independent
               ? `,read_definition::text,consumer,snapshot_kind,owner_epoch,state,queried,
                     coverage_publication::text,coverage_generation::text,
                     encode(sha256(convert_to(book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest${lineage}
             ), claimed AS (
               INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
               SELECT 0,$10,bootstrap,$11,regexp_replace($1,'(subjects|discovery)-g[1-9][0-9]*$',''),$11 FROM attached
               RETURNING bootstrap
             ) SELECT b.* FROM attached b JOIN claimed USING(bootstrap)`
               : `::text${lineage}`
           }`,
            values: attachment?.values ?? [
              consumer.physicalTarget,
              consumer.incarnation,
              resolved.definition.readDefinition,
              mixed ? [] : [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
              newId,
              independent ? 'pit:' + newId : hash(encode({ consumer, snapshot })),
              encode(consumer),
              snapshot,
              resolved.definition.source.epoch,
              ...(independent ? [registration.registration.id, deadline] : []),
              ...(mixed ? [ports.search.encodeConsumer(consumer)] : []),
              ...(assets ? [[request.assetRegistration, registration.registration.id]] : []),
            ],
          };
          if (independent) {
            // The claim and its exact Source cut are returned by the same native statement.
            const [row] = (
              await db.query<
                (
                  | (CutWitness & { bootstrap: string; original_opening?: string | null })
                  | { bootstrap: null; ready_placement: boolean | null; registration_bound: boolean }
                ) & {
                  rank_status?: 'granted' | 'pending' | 'refused' | null;
                  rank_consumer?: string;
                  rank_cut?: RankedBookPitOwner['cut'];
                }
              >(statement)
            ).rows;
            let attachedRank: RankedBookOpen | undefined;
            if (workParts && row) {
              // Keep the rank cost in its original admission stage and refund confirmed skips.
              const rankCost = publicFilterBindingCost();
              cost.inputKeys -= scopedBookRankClaimKeys;
              cost.dependencyPoints -= scopedBookRankClaimPoints;
              cost.rows -= scopedBookRankClaimPoints;
              cost.resultWrites--;
              if (row.rank_status) {
                const quiet = row.rank_status === 'granted' && row.rank_cut?.scope !== true;
                const refund = quiet ? DISCOVERY_BOOK_RANK_SCOPED_KEYS : 0;
                rankCost.inputKeys = scopedBookRankClaimKeys - refund;
                rankCost.dependencyPoints = rankCost.rows = scopedBookRankClaimPoints - refund;
                rankCost.resultWrites = 1;
                attachedRank = {
                  unopened: row.rank_status === 'granted',
                  cost: rankCost,
                  ...(row.rank_status === 'pending' && { rankPending: true as const }),
                  ...(row.rank_consumer &&
                    row.rank_cut && {
                      rankedOwner: { consumer: row.rank_consumer, cut: row.rank_cut },
                    }),
                };
              }
            }
            if (row?.bootstrap) return attachedCut(row.bootstrap, row, undefined, attachedRank, row.original_opening);
            if (discoveryBook) {
              if (!row || !('registration_bound' in row) || !row.registration_bound)
                throw new BindingError('definition_missing');
              // The hint chooses the reservation. The discounted statement
              // independently proves ready placement in its own snapshot.
              const ready = row.ready_placement === true;
              const captured = ready && preferred ? preferred : await captureWithdrawal(ready);
              const delta = captured?.delta;
              if (delta?.bootstrap) return attachedCut(delta.bootstrap, delta, delta.withdrawn_ids);
              if (delta && delta.status !== 'unclassified')
                throw new BookWithdrawalRefused('discovery_book_copy_pending');
            }
          } else {
            const [row] = (await db.query<{ bootstrap: string; original_opening?: string | null }>(statement)).rows;
            if (row) return attachedCut(row.bootstrap, undefined, undefined, undefined, row.original_opening);
          }
          if (bookList) {
            // Reserve the bounded visibility proof and the returned bootstrap before dispatch.
            if (inputLimit - cost.inputKeys < 210 + 2) throw new BookWithdrawalRefused('withdrawal_input_budget');
            const result = await nativeSourceQuery(db, captureBookWithdrawals, { ...captureInputs, members: [member] });
            const withdrawal = result[0];
            if (withdrawal?.bootstrap) return attachedCut(withdrawal.bootstrap, withdrawal.retained as BootstrapRow);
            if (withdrawal?.awaiting)
              throw new BookWithdrawalRefused(withdrawal.withdrawal_gate ?? 'owner_unavailable');
          }
        }
        if (usePublishedCoverage === 'discovery-book-attach-only') throw new BindingError('owner_unavailable');
        if (replay) {
          // A proved absence of attachable coverage can enter ordinary recovery.
          // Reacquire scalar custody before taking that path.
          const current = await ports.search.readGenerationPublicationCustody(
            pool,
            consumer,
            0,
            { deadline },
            undefined,
            'registration',
          );
          addCost(cost, current.cost);
          if (!('definition' in current)) return { ...current, cost };
          if (
            current.registeredDefinition !== replay.registeredDefinition ||
            !isDeepStrictEqual(current.registration, replay.registration)
          )
            throw new BindingError('definition_missing');
        }
        if (mixed) {
          // A second read must not replace the baseline while its original repair
          // is scanning, verifying writers or acknowledging the receiver homes. The
          // adopted job owns its evidence after the preparation PIT expires.
          const pending = await db.query<{ bootstrap: string; complete: boolean }>(mixedPendingOriginal, [
            registration.registration.id,
            encode(consumer),
            resolved.definition.readDefinition,
            consumer.physicalTarget,
            consumer.incarnation,
            usePublishedCoverage === 'reconcile',
          ]);
          // A completed preparation holds its original baseline through alias publication, even after its PIT expires.
          if (pending.rows[0]?.complete) throw new BindingError('owner_unavailable');
          if (pending.rows[0])
            return { status: 'repairing' as const, bootstrapId: '0:' + pending.rows[0].bootstrap, cost };
        }
      }
      const open = async (client: CommandTransaction) => {
        if ('catalogueCoverage' in capture && capture.catalogueCoverage) {
          cost.inputKeys += 4;
          cost.dependencyPoints += 4;
          cost.rows += 4;
        }
        const [inserted] = await nativeSourceQuery(client, beginBootstrap, {
          bootstrap: randomUUID(),
          read_definition: resolved.definition.readDefinition,
          request_key: hash(encode({ consumer, snapshot })),
          consumer: encode(consumer),
          snapshot_kind: snapshot,
          mixed: 'representation' in capture,
        });
        if (!inserted) throw new BindingError('configuration_changed');
        return loadBootstrap('0:' + inserted, client, resolved.definition);
      };
      const reserve = request.reserveFacet;
      if (!existing && reserve) {
        if (snapshot !== 'prepared' || !('facetPopulation' in capture) || registration.registration.partition !== 0)
          throw new BindingError('binding_mismatch');
        // A later sibling may have only enough HTTP time to start a cut. Commit its
        // delivery with that cut before the worker enrolls even the first Access home.
        return withBoundedCommandConnection(db, deadline, async (client) => {
          await client.query('BEGIN');
          const { row, bootstrap } = await open(client);
          if (
            row.state !== 'capturing' ||
            row.held_birth != null ||
            row.coverage_publication !== null ||
            row.account_after !== row.coverage_after ||
            bootstrap.snapshot !== 'prepared' ||
            row.consumer !== encode(consumer) ||
            !(await reserve(client, bootstrap))
          )
            throw new BindingError('owner_unavailable');
          checkDeadline({ deadline });
          await client.query('COMMIT');
          return { status: 'repairing' as const, bootstrapId: bootstrap.id, cost };
        });
      }
      // The old locator may have been retried after the pointer moved. Lock the
      // named publication through the ordinary, idempotent bootstrap insertion.
      const cut =
        existing ??
        (displaced
          ? await withBoundedCommandConnection(db, deadline, async (client) => {
              await client.query('BEGIN');
              const current = await nativeSourceQuery(client, mixedBookRenewal, {
                physical_target: consumer.physicalTarget,
                incarnation: consumer.incarnation,
                read_definition: resolved.definition.readDefinition,
                bootstrap: nativeId(displaced.bootstrap),
                consumer: ports.search.encodeConsumer(consumer),
                registration: registration.registration.id,
                observation: displaced.observation,
                execution: displaced.execution,
                source_home: displaced.partition,
                source_epoch: displaced.epoch,
                source_position: displaced.position.toString(),
              });
              if (current?.superseded) displaced.supersede();
              if (!current?.renew || current.superseded) throw new BindingError('owner_unavailable');
              const opened = await open(client);
              checkDeadline({ deadline });
              await client.query('COMMIT');
              return opened;
            })
          : await open(db));
      const inserted = cut.row.bootstrap;
      let keyPageAdvanced = false;
      let requireCursorAdvance = false;
      let committed: Awaited<ReturnType<typeof loadBootstrap>> | undefined;
      let readingCommitted = false;
      if (cut.row.state === 'capturing') {
        if (cut.row.held_birth != null) throw new BindingError('owner_unavailable');
        const baseline = {
          bootstrap: inserted,
          registration: registration.registration,
          definition: resolved.definition.readDefinition,
          consumer: ports.search.encodeConsumer(consumer),
          accounts: 'representation' in capture,
        };
        const catalogue = 'catalogueCoverage' in capture && capture.catalogueCoverage === true;
        const keys = publicFilterCoverageKeys(resolved.definition.dependencyKeys, catalogue);
        const compilerKeys = baseline.accounts ? [...keys, PUBLIC_FILTER_ACCOUNT_DOMAIN].sort() : keys;
        const grouped = ports.access.newAccountEnrollment;
        const registrationPage = !baseline.accounts && !catalogue;
        const resumed =
          registrationPage &&
          existing?.row.coverage_generation != null &&
          existing.row.coverage_publication === null &&
          existing.row.publication_job === null
            ? grouped
            : undefined;
        requireCursorAdvance = resumed !== undefined;
        if (cut.row.account_after !== cut.row.coverage_after) throw new BindingError('owner_unavailable');
        try {
          if (cut.row.coverage_generation === null) await beginPublicFilterCoverageBaseline(db, baseline, deadline);
          const offer = {
            inputBudget: Math.min(preparationInputLimit, inputLimit) - cost.inputKeys,
            keyCount: compilerKeys.length,
            homesLeft: Math.min(4096 - cut.row.account_after, grouped?.groupSize ?? 1),
          };
          const withProbe = { ...offer, probeInputsPerHome: grouped?.probeInputsPerHome ?? 0 };
          let page = planPublicFilterEnrollment(registrationPage ? offer : withProbe);
          let missedProbeInputs = 0;
          const receipts: AccountDiscoveryEnrollment[] = [];
          const nativeInput = {
            bootstrap: inserted,
            registration: baseline.registration,
            readDefinition: baseline.definition,
            keys: compilerKeys,
            keyLimit: page.keyLimit,
            accounts: baseline.accounts,
          };
          const enrollment = (partition: number) =>
            ports.access.enrollAccountHome(db, { partition, ...nativeInput }, { deadline });
          const originalPrefix = (start: number, count: number) =>
            readPublicFilterRegistrationReceiptPrefix(
              db,
              { ...baseline, keys: compilerKeys },
              { start, end: start + count },
              deadline,
            );
          let failure: PromiseRejectedResult | undefined;
          while (receipts.length < page.homes) {
            const start = cut.row.account_after + receipts.length;
            const remaining = page.homes - receipts.length;
            if (resumed) {
              // In addition to the shared estimate, fund the exact group markers.
              // Access 14 + 2k, verification 3, adoption 16 per home + 3, reload 5.
              const fullHomes = Math.floor((offer.inputBudget - 8) / (33 + 2 * compilerKeys.length));
              const count = compilerKeys.length <= page.keyLimit ? Math.min(remaining, fullHomes) : 0;
              let staged: AccountDiscoveryEnrollment | undefined;
              if (count > 0) {
                // One transaction even for the last home. Never spend a second group
                // or a wave of singles after a short prefix or a refused probe.
                const partitions = Array.from({ length: count }, (_, i) => start + i);
                const result = await resumed.enroll(
                  db,
                  { ...nativeInput, accounts: false, partitions },
                  { deadline },
                  'registration-prefix',
                );
                if (result && 'staged' in result) staged = result.staged;
                else receipts.push(...(result ?? (await originalPrefix(start, count))));
              } else {
                // A wide closure may already have committed its last key slice.
                // Verify that original first, otherwise fund only one more slice.
                receipts.push(...(await originalPrefix(start, 1)));
                if (!receipts.length) staged = await enrollment(start);
              }
              if (staged) {
                // Access committed real work. A completed home still needs independent
                // verification and locked adoption on the next repair of this job.
                requireCursorAdvance = false;
                keyPageAdvanced = !staged.complete;
              }
              break;
            }
            const count = Math.min(remaining, grouped?.groupSize ?? 3);
            const partitions = Array.from({ length: count }, (_, i) => start + i);
            if (grouped && count > 1 && compilerKeys.length <= page.keyLimit) {
              const fresh = await grouped.enroll(db, { ...nativeInput, partitions }, { deadline });
              if (fresh) {
                receipts.push(...fresh);
                continue;
              }
              // A retained pin, receipt or unavailable home costs the probe as
              // well as its single-home retry. Keep both inside the original offer.
              if (registrationPage) {
                // A lost registration commit can leave this page's exact original
                // receipts in Access. Resume only their contiguous pinned prefix.
                const original = await originalPrefix(start, count);
                if (original.length) {
                  receipts.push(...original);
                  break;
                }
                missedProbeInputs += count * (grouped.probeInputsPerHome + 4);
                page = planPublicFilterEnrollment({ ...offer, inputBudget: offer.inputBudget - missedProbeInputs });
              }
            }
            const fallbackHomes = Math.min(count, page.homes - receipts.length);
            const batch: PromiseSettledResult<AccountDiscoveryEnrollment>[] = [];
            for (let offset = 0; offset < fallbackHomes; offset += 3) {
              const ready = await Promise.allSettled(
                partitions.slice(offset, Math.min(offset + 3, fallbackHomes)).map(enrollment),
              );
              batch.push(...ready);
              if (ready.some((result) => result.status === 'rejected' || !result.value.complete)) break;
            }
            for (const result of batch) {
              if (result.status === 'rejected') {
                failure = result;
                break;
              }
              if (!result.value.complete) {
                keyPageAdvanced = true;
                break;
              }
              receipts.push(result.value);
            }
            if (receipts.length !== start - cut.row.account_after + count) break;
          }
          if (registrationPage) {
            await adoptPublicFilterRegistrationBaselinePage(db, baseline, receipts, deadline);
          } else {
            committed = await adoptPublicFilterCoverageBaselinePage(
              db,
              baseline,
              receipts,
              deadline,
              existing?.enrollmentRegistration
                ? async (client) => {
                    if (failure || receipts.length !== page.homes) return;
                    readingCommitted = true;
                    return loadBootstrap('0:' + inserted, client, resolved.definition);
                  }
                : undefined,
            );
          }
          if (failure) throw failure.reason;
        } catch (error) {
          if (readingCommitted || ports.access.classifyUnavailability(error) !== 'contention') throw error;
        }
      }
      // A staged home can leave no receipts for the bounded adoption checkout.
      if (!committed) checkDeadline({ deadline });
      const begun = committed ?? (await loadBootstrap('0:' + inserted, db, resolved.definition));
      if (requireCursorAdvance && begun.row.state === 'capturing' && begun.row.coverage_after <= cut.row.coverage_after)
        throw new BindingError('owner_unavailable');
      if (begun.row.state === 'capturing')
        return {
          status: 'preparing' as const,
          bootstrap: begun.bootstrap,
          enrollmentAdvanced:
            begun.row.coverage_after > cut.row.coverage_after || (!existing?.receiptPageOnly && keyPageAdvanced),
          cost,
        };
      if (begun.row.state !== 'begun' || !begun.row.coverage_sealed || begun.row.coverage_after !== 4096)
        throw new BindingError('owner_unavailable');
      return { status: 'begun' as const, bootstrap: begun.bootstrap, cost };
    });
  }

  async function settleNative(
    request: Parameters<PublicFilterSourceBootstrapBinding['settle']>[0],
    context: PublicFilterConsumerContext,
    publicationCost?: BindingCost,
    mixedMaintenance = false,
  ) {
    const input = structuredClone(request),
      deadline = context.deadline;
    const exact = await joinNativeCut({ queried: input.queried, execution: input.execution }, { deadline }, 'repair');
    if (exact.status !== 'joined') return exact;
    const { cut: _cut, custodyReceipt, ...joined } = exact;
    let ackAttempted = false;
    const result = await run({ deadline }, async (cost, db) => {
      addCost(cost, joined.cost);
      const cut = await loadBootstrap(input.bootstrap, db, joined.definition);
      if (
        cut.row.state !== 'adopted' ||
        cut.row.queried !== joined.queried.snapshot.observation ||
        encode(joined.covered) !== encode(cut.bootstrap.covered)
      )
        throw new BindingError('binding_mismatch');
      if (mixedMaintenance && !('representation' in cut.definition.capture)) throw new BindingError('binding_mismatch');
      const chain = repairChain(cut.bootstrap, joined);
      if (cut.row.ack_protocol === 1) {
        if (mixedMaintenance || !boundSubjectPublication(cut, input)) throw new BindingError('binding_mismatch');
        const terminal = await readPublicFilterRepairVerificationTip(db, chain);
        if (!terminal?.complete || terminal.next !== null || !terminal.root)
          throw new BindingError('owner_unavailable');
        const readback = async () => {
          if (publicationCost && publicationCost.inputKeys + cost.inputKeys + 100 > preparationInputLimit)
            throw new BindingError('owner_unavailable');
          const result = await adoptPublicFilterManifestAck(db, chain, terminal.step).catch((error) => {
            ackAttempted = true;
            throw error;
          });
          ackAttempted = result !== null;
          if (result?.advanced) cost.frontierWrites++;
          if (result && !result.advanced && result.after !== 4096) throw new BindingError('owner_unavailable');
          return result;
        };
        const original = await readback();
        if (original?.advanced) return { ...fail('owner_unavailable', cost), advanced: true as const };
        const spent = { ...cost };
        if (publicationCost) addCost(spent, publicationCost);
        // Reserve readback before Search starts; it has its own bounded native
        // winner proof and can return pending over several funded turns.
        spent.inputKeys += 100;
        spent.bytes += 32 * 1024;
        const settled = await ports.search.withRepairAllowance(
          spent,
          () =>
            ports.search.readRepairSettlement(
              pool,
              {
                queried: input.queried,
                execution: input.execution,
                ...(!original && { commitReceiverManifest: true as const }),
              },
              { deadline },
            ),
          true,
        );
        addCost(cost, settled.cost);
        if (settled.status !== 'settled') return { ...settled, cost };
        requireSameDefinition(cut.definition, settled.definition);
        if (
          !isDeepStrictEqual(settled.queried, joined.queried) ||
          !isDeepStrictEqual(settled.execution, joined.execution)
        )
          throw new BindingError('binding_mismatch');
        const committed = await readback();
        if (!committed || committed.settlement !== settled.settlement.id) throw new BindingError('owner_unavailable');
        return committed.advanced
          ? { ...fail('owner_unavailable', cost), advanced: true as const }
          : { ...joined, terminal: { step: terminal.step, root: terminal.root }, settlement: settled.settlement, cost };
      }
      const seal = await readPublicFilterRepairHomeSeal(db, chain);
      // This is the actual independent terminal prefix, not the producer's
      // complete flag, an exhausted enumeration or a clean serving probe.
      if (!seal || seal.after < 0 || seal.after > 4096 || (seal.after < 4096 && !seal.step))
        throw new BindingError('owner_unavailable');
      const predecessor = seal.after === 4096 ? seal.terminal_predecessor : seal.predecessor;
      const original = seal.after === 4096 ? null : decode<RepairRecord>(seal.state);
      const windows: PublicFilterCreationWindow[] = [];
      const batched = publicationCost !== undefined && original?.windowBatch !== undefined;
      // After the first authority read the remaining ACK work is one more
      // authority read (9 keys/home), receiver ACK (10/home + 7), and the
      // terminal prefix update with its trigger (9/home + 7).
      const ackKeys = (homes: number) => 14 + 28 * homes;
      const ackBytes = (homes: number) => 48 * 1024 + 8 * 1024 * homes;
      if (original?.windowBatch) {
        if (original.input.phase !== 'window') throw new BindingError('binding_mismatch');
        const batch = original.windowBatch;
        const available = preparationInputLimit - (publicationCost?.inputKeys ?? 0) - cost.inputKeys;
        const cap = batched
          ? Math.min(PUBLIC_FILTER_REPAIR_ACK_BATCH_LIMIT, Math.max(1, Math.floor((available - ackKeys(1)) / 9)))
          : 1;
        const end = Math.min(4096, seal.home + cap);
        const append = (retained: NonNullable<RepairRecord['windowBatch']>) => {
          const start = seal.home + windows.length;
          for (let home = start; home < Math.min(end, retained.from + retained.count); home++) {
            const window = creationWindowFromBatch(retained, home);
            if (!window) throw new BindingError('owner_unavailable');
            windows.push(window);
          }
        };
        append(batch);
        if (windows.length === 0) throw new BindingError('owner_unavailable');
        // Use the remainder of this ACK page when the next independently
        // verified compact range starts exactly where the current one ends.
        const next = seal.home + windows.length;
        if (next < end) {
          for (const row of await readPublicFilterRepairHomeBatches(db, chain, seal.terminal, next, end)) {
            const original = decode<RepairRecord>(row.state);
            if (
              row.home !== seal.home + windows.length ||
              original.input.phase !== 'window' ||
              original.windowBatch?.from !== row.home
            )
              break;
            append(original.windowBatch);
          }
        }
      } else if (original) {
        const window = closedCreationBridge(original);
        if (!window || window.partition !== seal.home) throw new BindingError('binding_mismatch');
        windows.push(window);
      }
      const verify = async () => {
        if (original?.windowBatch) return; // The authority read checks every retained verified window.
        const verified = await bootstrapBinding.readRepairStep(
          {
            bootstrap: input.bootstrap,
            queried: input.queried,
            execution: input.execution,
            predecessor,
          },
          { deadline },
        );
        addCost(cost, verified.cost);
        if (
          verified.status !== 'verified' ||
          verified.step !== (seal.after === 4096 ? seal.terminal : seal.step) ||
          verified.complete !== (seal.after === 4096)
        )
          throw new BindingError('owner_unavailable');
      };
      // The completed seal has no open window. Its current terminal verification
      // follows Search's independent settlement on this same allowance.
      if (!publicationCost || seal.after !== 4096) await verify();
      const authority = async (range: readonly PublicFilterCreationWindow[]) => {
        if (!range.length) return [];
        // Drive each authority lookup from its retained window, including on a
        // cold database where joins can otherwise scan a whole relation.
        // Reserve each of the six native relation points even when a check fails.
        const { rows } = await db.query<
          PublicFilterRepairHome & {
            registration: string;
            registration_partition: number;
            current_position: string;
            current_revision: string;
            current_claim: string;
          }
        >(
          `/* semantic.native-keyed:${6 * range.length}:${9 * range.length} */
             SELECT live.*
             FROM jsonb_to_recordset($1::jsonb) AS x(home integer,epoch integer,receipt text,base bigint,through bigint)
             CROSS JOIN LATERAL (
               SELECT e.partition_no AS home,e.registration,e.registration_partition,e.owner_epoch AS epoch,
                 e.receipt,e.source_position::text,e.native_enqueue_revision::text AS enqueue,
                 e.native_revision::text AS revision,e.native_claim_revision::text AS claim_revision,
                 h.position::text AS current_position,
                 a.revision::text AS current_revision,a.claim_revision::text AS current_claim,
                 e.complete,p.epoch,p.write_state,h.owner_epoch AS source_epoch,
                 c.consumer,c.position::text AS checkpoint_position,c.epoch AS checkpoint_epoch,
                 b.state,b.coverage_sealed,b.coverage_after
               FROM semantic.public_filter_home_enrollment e
               JOIN core.partition p ON p.partition_no=e.partition_no
               JOIN semantic.public_filter_privacy_head h ON h.partition_no=e.partition_no
               JOIN access.account_discovery_population a ON a.partition_no=e.partition_no
               JOIN core.consumer_checkpoint c ON (c.partition_no,c.consumer)=(e.partition_no,e.creation_consumer)
               JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,e.bootstrap)
               WHERE (e.partition_no,e.bootstrap)=(x.home,$2)
                 AND e.complete AND e.receipt=x.receipt AND e.creation_position=x.base
                 AND e.creation_consumer=$3 AND e.read_definition=$4
                 AND p.position>=x.through
                 AND p.write_state='active' AND p.epoch=e.owner_epoch AND p.epoch=x.epoch
                 AND h.owner_epoch=p.epoch AND h.position>=e.source_position
                 AND c.position<=e.creation_position AND (c.epoch IS NULL OR c.epoch=p.epoch)
                 AND b.state='adopted' AND b.coverage_sealed AND b.coverage_after=4096
               OFFSET 0
             ) live
             ORDER BY live.home`,
          [
            JSON.stringify(
              range.map(({ partition, epoch, receipt, base, through }) => ({
                home: partition,
                epoch,
                receipt,
                base: String(base),
                through: String(through),
              })),
            ),
            chain.bootstrap,
            publicFilterCreationConsumer(chain.bootstrap),
            joined.definition.readDefinition,
          ],
        );
        return rows;
      };
      const before = await authority(windows);
      const gap = windows.findIndex((window, index) => before[index]?.home !== window.partition);
      let count = gap === -1 ? windows.length : gap;
      if (windows.length > 0 && count === 0) throw new BindingError('configuration_changed');
      if (batched) cost.candidates += before.length;
      const originalTerminal =
        mixedMaintenance && seal.terminal_predecessor !== null
          ? { step: seal.terminal, predecessor: seal.terminal_predecessor, root: seal.root }
          : undefined;
      const readSettlement = () =>
        ports.search.readRepairSettlement(
          pool,
          {
            queried: input.queried,
            execution: input.execution,
            ...(originalTerminal && {
              retainedSourceTerminal: {
                bootstrap: input.bootstrap,
                step: originalTerminal.step,
                predecessor: originalTerminal.predecessor,
                initialCustody: custodyReceipt,
                confirm: (client: Pick<Pool, 'query'>) =>
                  confirmPublicFilterRepairTerminal(client, chain, originalTerminal, {
                    ...cut.row,
                    queried: input.queried.snapshot.observation,
                  }),
              },
            }),
          },
          { deadline },
        );
      const spent = publicationCost ? { ...publicationCost } : undefined;
      if (spent) {
        addCost(spent, cost);
        if (batched) {
          // Leave room for at least one fully measured ACK after Search's proof.
          spent.inputKeys += ackKeys(1);
          spent.bytes += ackBytes(1);
        }
      }
      const settled = await (spent ? ports.search.withRepairAllowance(spent, readSettlement, true) : readSettlement());
      addCost(cost, settled.cost);
      if (settled.status !== 'settled') return { ...settled, cost };
      requireSameDefinition(cut.definition, settled.definition);
      if (
        !isDeepStrictEqual(settled.queried, joined.queried) ||
        !joined.execution ||
        settled.execution.id !== joined.execution.id ||
        !isDeepStrictEqual(settled.execution.start, joined.execution.start) ||
        !isDeepStrictEqual(settled.execution.ownRows, joined.execution.ownRows)
      )
        throw new BindingError('binding_mismatch');
      // Search performs staged foreign owner reads. Re-read the original Source window after it
      // releases them; the native settlement locator alone cannot preserve Source currency.
      await verify();
      if (batched && publicationCost) {
        const remaining = preparationInputLimit - publicationCost.inputKeys - cost.inputKeys;
        const bytes = 4 * 1024 * 1024 - publicationCost.bytes - cost.bytes;
        count = Math.min(count, Math.floor((remaining - 14) / 28), Math.floor((bytes - ackBytes(0)) / (8 * 1024)));
        if (count < 1) throw new BindingError('owner_unavailable');
      }
      const range = windows.slice(0, count);
      // Both reads require the live log to cover the captured window. A later
      // unrelated command may advance its tail while Search verifies settlement.
      const current = await authority(range);
      const changed = range.findIndex((_, index) => !isDeepStrictEqual(before[index], current[index]));
      const after = changed === -1 ? current : current.slice(0, changed);
      if (count > 0 && after.length === 0) throw new BindingError('configuration_changed');
      if (after.length) {
        if (
          batched &&
          publicationCost &&
          (publicationCost.inputKeys + cost.inputKeys + 14 + 19 * after.length > preparationInputLimit ||
            publicationCost.bytes + cost.bytes + 32 * 1024 + 4 * 1024 * after.length > 4 * 1024 * 1024)
        )
          throw new BindingError('owner_unavailable');
        const first = after[0]!;
        if (
          after.some(
            (home) =>
              home.registration !== first.registration || home.registration_partition !== first.registration_partition,
          )
        )
          throw new BindingError('binding_mismatch');
        const baseline: PublicFilterRepairBaseline = {
          bootstrap: nativeId(input.bootstrap),
          registration: first.registration,
          registrationPartition: first.registration_partition,
          observation: settled.queried.snapshot.observation,
          execution: settled.execution.id,
          settlement: settled.settlement.id,
          consumer: ports.search.encodeConsumer(settled.queried.consumer),
          physicalTarget: settled.queried.consumer.physicalTarget,
          incarnation: settled.queried.consumer.incarnation,
        };
        ackAttempted = publicationCost !== undefined;
        await acknowledgePublicFilterRepairBaseline(
          db,
          baseline,
          after.map(({ home, epoch, receipt, source_position, enqueue, revision, claim_revision }) => ({
            home,
            epoch,
            receipt,
            source_position,
            enqueue,
            revision,
            claim_revision,
          })),
          deadline,
        );
        // The Source frontier is adopted only after the actual registration
        // ACK commit. A crash before this CAS repeats that same prefix safely.
        cost.frontierWrites++;
        if (!(await advancePublicFilterRepairAckFrontier(db, chain, seal.terminal, seal.home, after.length)))
          throw new BindingError('owner_unavailable');
        bookAckAdvanced?.(seal.home + after.length);
        // The next turn funds the original population-start and publication-fence proofs.
        if (publicationCost || seal.home + after.length < 4096)
          return { ...fail('owner_unavailable', cost), advanced: true as const };
      }
      return {
        ...joined,
        terminal: { step: seal.terminal, root: seal.root },
        settlement: settled.settlement,
        cost,
      };
    });
    // An uncertain receiver commit or frontier reply resumes settlement of the same terminal.
    return ackAttempted && result.status !== 'joined' && !('advanced' in result)
      ? { ...result, ackAttempted: true as const }
      : result;
  }

  function boundSubjectPublication(
    cut: Awaited<ReturnType<typeof loadBootstrap>>,
    input: { execution: string; queried: PublicFilterQueriedObservation },
  ) {
    return (
      !('representation' in cut.definition.capture) &&
      cut.row.publication_job === input.execution &&
      cut.row.publication_execution === input.execution &&
      cut.row.publication_observation === input.queried.snapshot.observation
    );
  }

  function stockSubjectRepairAdvance(cut: Awaited<ReturnType<typeof loadBootstrap>>, originalSubject: boolean) {
    return originalSubject && cut.row.ack_protocol === 0 && cut.row.subscription_protocol === 0;
  }

  // A statement facet still needs the original Book scan. It can reuse the
  // same proof of zero active selections without acquiring a hit window.
  function preparedStatementFacet(cut: Awaited<ReturnType<typeof loadBootstrap>>) {
    const { capture, dependencyKeys } = cut.definition;
    if (cut.row.snapshot_kind !== 'prepared' || 'representation' in capture || !('facetPopulation' in capture))
      return false;
    const property = capture.facetPopulation;
    return (
      typeof property === 'string' &&
      property.length > 0 &&
      dependencyKeys.some((key) => key.kind === 'property' && key.property === property)
    );
  }

  // Ordinary prepared Subject cuts can count events inside one open window.
  // This grants neither a wider home walk nor a packed Subject range.
  function admitsPreparedSubjectEvents(cut: Awaited<ReturnType<typeof loadBootstrap>>, inputLimit: number) {
    const { row, definition } = cut;
    const { capture } = definition;
    return (
      inputLimit <= 64 &&
      row.state === 'adopted' &&
      row.snapshot_kind === 'prepared' &&
      row.publication_job === null &&
      row.coverage_publication === null &&
      row.held_birth === null &&
      !('catalogueCoverage' in capture) &&
      !('representation' in capture) &&
      !('purpose' in capture) &&
      !('facetPopulation' in capture)
    );
  }

  function admitsRepairHomeBatch(cut: Awaited<ReturnType<typeof loadBootstrap>>, subjectPublication: boolean) {
    return subjectPublication || 'representation' in cut.definition.capture || preparedStatementFacet(cut);
  }

  type RepairReadScope = {
    input: Omit<NativeSourceRepairStepRead, 'predecessor'>;
    deadline: number;
    joined?: Extract<Awaited<ReturnType<typeof joinNativeCut>>, { status: 'joined' }>;
    accounts?: { ids: readonly string[]; observations?: ReadonlyMap<string, AccountDiscoveryRepairObservation> };
  };
  const repairReadBatch = new AsyncLocalStorage<RepairReadScope>();
  async function beginBookPages(requests: readonly NativeBookPreparation[], context: PublicFilterConsumerContext) {
    if (requests.length < 1 || requests.length > MAX_PAGE_READS) throw new RangeError('Invalid Book capture width');
    const inputs = requests.map(({ source, definition, ...plan }) => ({
      ...structuredClone(plan),
      source,
      definition,
    }));
    const waits = inputs.map(() => Promise.withResolvers<BookCutGroup | undefined>());
    const first = inputs[0]!;
    const scope = (v: NativeBookPreparation) => [
      v.consumer.physicalTarget,
      v.consumer.incarnation,
      v.definition.source,
      v.definition.meaning.digest,
      v.definition.dependencyKeys,
    ];
    if (
      inputs.some(
        (v) =>
          !resolvedDefinitions.has(v.definition) ||
          v.snapshot !== 'pit' ||
          !('bookTypeList' in v.capture) ||
          v.capture.bookTypeList !== true ||
          !isDeepStrictEqual(scope(v), scope(first)),
      )
    )
      throw new TypeError('Incompatible Book captures');
    if (inputs.length === 1)
      return [await beginRetained(first, context, undefined, first.inputLimit, true, first.definition)];
    const registrations = await ports.search.readBookRegistrations?.(pool, inputs, context);
    const begun: Promise<NativePublicFilterPreparation>[] = [];
    let next = 0;
    // A parked member owns no checkout. Bound the registration and final cut loads on either side of the group.
    async function prepare() {
      while (next < inputs.length) {
        const i = next++,
          v = inputs[i]!;
        begun[i] = beginRetained(
          v,
          context,
          undefined,
          v.inputLimit,
          true,
          v.definition,
          waits[i]!.resolve,
          registrations?.[i],
        ).finally(() => waits[i]!.resolve(undefined));
        void begun[i]!.catch(() => {});
        await waits[i]!.promise;
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, inputs.length) }, prepare));
    const byMember = await Promise.all(waits.map((w) => w.promise));
    const group = byMember.filter((w) => w !== undefined);
    if (group.length) {
      try {
        if (new Set(group.map((v) => v.member.definition)).size !== group.length)
          throw new TypeError('Duplicate Book capture definition');
        const result = await group[0]!.capture(group.map((v) => v.member));
        // The SQL reservation includes the first cut. Attribute one cut to
        // each plan, then split only the common proof and wire envelope.
        const common = publicFilterBindingCost();
        addCost(common, result.cost);
        const dispatched = common.statements > 0;
        if (dispatched) {
          common.resultWrites--;
          common.rows -= 2;
          common.dependencyPoints -= 2;
          common.inputKeys -= 4;
        }
        group.forEach((item, position) => {
          for (const key of Object.keys(common) as (keyof BindingCost)[])
            item.cost[key] += Math.floor((common[key] + position) / group.length);
          if (dispatched) {
            item.cost.resultWrites++;
            item.cost.rows += 2;
            item.cost.dependencyPoints += 2;
            item.cost.inputKeys += 4;
          }
        });
        if (!('rows' in result)) throw new BindingError(result.reason);
        const byDefinition = new Map(result.rows.map((row) => [row.definition, row]));
        if (byDefinition.size !== group.length || group.some((v) => !byDefinition.has(v.member.definition)))
          throw new BindingError('binding_mismatch');
        let position = 0;
        async function attach() {
          while (position < byMember.length) {
            const index = position++,
              member = byMember[index];
            if (member) {
              member.answer.resolve(byDefinition.get(member.member.definition)!);
              await begun[index]!.catch(() => {});
            }
          }
        }
        await Promise.all(Array.from({ length: Math.min(4, group.length) }, attach));
      } catch (error) {
        for (const v of group) v.answer.reject(error);
      }
    }
    return Promise.all(begun);
  }
  const bootstrapBinding: PublicFilterSourceBootstrapBinding = {
    ...binding,
    async readRepairStep(request, context) {
      const input = structuredClone(request),
        deadline = context.deadline;
      const reportRefusal = bookRepairStepRefusal;
      const pending = run({ deadline }, async (cost, db) => {
        if (
          !input.bootstrap.startsWith('0:') ||
          !input.execution ||
          input.execution.length > 4096 ||
          (input.predecessor !== null && !uuid.test(input.predecessor))
        )
          throw new BindingError('binding_mismatch');
        const bootstrapId = nativeId(input.bootstrap);
        const batch = repairReadBatch.getStore();
        const scope =
          batch?.deadline === deadline &&
          batch.input.bootstrap === input.bootstrap &&
          batch.input.execution === input.execution &&
          isDeepStrictEqual(batch.input.queried, input.queried)
            ? batch
            : undefined;
        const reused = scope?.joined;
        const joined =
          reused ??
          (await joinNativeCut({ queried: input.queried, execution: input.execution }, { deadline }, 'repair'));
        if (!reused) addCost(cost, joined.cost);
        if (joined.status !== 'joined') return { ...joined, cost };
        const { cut } = joined;
        if (
          cut.bootstrap.id !== input.bootstrap ||
          cut.row.state !== 'adopted' ||
          cut.row.queried !== joined.queried.snapshot.observation ||
          encode(cut.bootstrap.covered) !== encode(joined.covered)
        )
          throw new BindingError('binding_mismatch');
        if (scope) scope.joined = joined;
        const chain = repairChain(cut.bootstrap, joined);
        const originalSubject = boundSubjectPublication(cut, input);
        const keys = {
          bootstrap: bootstrapId,
          execution: input.execution,
          predecessor: input.predecessor ?? '',
        };
        // Settlement reopens a durable verification prefix. Resolve its original
        // page, predecessor and native link together before rechecking live evidence.
        const proof = scope ? await nativeSourceQuery(db, repairProof, { ...keys, binding: chain.binding }) : null;
        const mixed = 'representation' in cut.definition.capture;
        const link =
          !scope && (originalSubject || (mixed && input.predecessor !== null))
            ? await nativeSourceQuery(db, repairLink, { ...keys, binding: chain.binding })
            : null;
        const row = scope ? proof : (link ?? (await nativeSourceQuery(db, repairRead, keys)));
        if (
          !row ||
          row.step === null ||
          row.state === null ||
          row.complete === null ||
          row.receipt_protocol !== 1 ||
          row.input_limit === null ||
          row.predecessor !== input.predecessor
        )
          throw new BindingError('owner_unavailable');
        const step = row.step;
        const record = decode<RepairRecord>(row.state);
        if (
          record.input.heldBirth !== (cut.row.held_birth ?? undefined) ||
          (record.input.heldBirth !== undefined && !originalSubject)
        )
          throw new BindingError('binding_mismatch');
        const receiptDigests = unpackRepairLocatorDigests(row.repair_locator_digests, row.input_limit);
        // Resolve the actual native predecessor, not an asserted matching cursor.
        // Its immutable successor binds the next input even on a crash/replay.
        if (input.predecessor !== null) {
          let predecessorState = proof?.predecessor_state ?? link?.predecessor_state;
          if (link) {
            if (link.predecessor_complete !== false || link.predecessor_protocol !== 1)
              throw new BindingError('binding_mismatch');
          } else if (!proof) {
            const predecessor = await nativeSourceQuery(db, repairState, {
              bootstrap: bootstrapId,
              execution: input.execution,
              step: input.predecessor,
            });
            if (!predecessor || predecessor.complete || predecessor.receipt_protocol !== 1)
              throw new BindingError('binding_mismatch');
            predecessorState = predecessor.state;
          }
          if (!predecessorState || encode(decode<RepairRecord>(predecessorState).next) !== encode(record.input))
            throw new BindingError('binding_mismatch');
        } else if (
          (record.input.heldPageStart !== undefined &&
            (!originalSubject ||
              cut.row.subscription_protocol !== 1 ||
              !record.input.heldBirth ||
              record.input.heldPageStart !== 0)) ||
          record.input.partition !== 0 ||
          record.input.owner !== undefined ||
          record.input.phase !== 'scan' ||
          record.input.after !== null ||
          record.input.subject !== null ||
          record.input.epoch !== null ||
          record.input.version !== null ||
          record.input.projection !== null ||
          record.input.bridge !== undefined ||
          record.input.resumeBridge !== undefined ||
          record.input.bridgeThrough !== undefined ||
          record.input.resumeAccountScan !== undefined
        ) {
          throw new BindingError('binding_mismatch');
        }
        if (!uuid.test(step) || !uuid.test(record.input.advance)) throw new BindingError('binding_mismatch');
        const subjectPublication = originalSubject && record.account === undefined;
        if (
          input.scanOnly &&
          (!subjectPublication ||
            input.predecessor === null ||
            row.complete ||
            !subjectHomeScan(record.input) ||
            record.scan?.kind !== 'semantic' ||
            row.input_limit > repairHomeBatchLimit ||
            record.output !== null ||
            receiptDigests.length !== 0)
        )
          throw new BindingError('owner_unavailable');
        let repairs: PublicSourceRepair[] = [];
        let expected: RepairState | undefined;
        let expectedScan: RepairRecord['scan'];
        let expectedWindowBatch: RepairRecord['windowBatch'];
        let expectedBridgeEvents: RepairRecord['bridgeEvents'];
        let subject: SubjectRepairWriterObligation | undefined;
        if (row.complete) {
          if (
            !terminalRepairState(record.input) ||
            input.predecessor === null ||
            record.output !== null ||
            record.account !== undefined ||
            receiptDigests.length !== 0 ||
            (!proof && !(await readPublicFilterRepairVerification(db, chain, input.predecessor)))
          )
            throw new BindingError('owner_unavailable');
          expected = record.input;
        } else if (record.input.partition === 4096) {
          if (
            record.input.phase !== 'scan' ||
            record.input.subject !== null ||
            record.input.after !== null ||
            record.input.epoch !== null ||
            record.output !== null ||
            record.account !== undefined ||
            receiptDigests.length !== 0
          )
            throw new BindingError('binding_mismatch');
          expected =
            'representation' in cut.definition.capture && record.input.owner !== 'accounts'
              ? {
                  ...record.input,
                  owner: 'accounts',
                  partition: 0,
                  after: null,
                  subject: null,
                  epoch: null,
                  phase: 'scan',
                }
              : {
                  ...record.input,
                  owner: 'semantic',
                  partition: 0,
                  after: null,
                  subject: null,
                  epoch: null,
                  phase: 'window',
                };
        } else if (atHeldBridgePageEnd(record.input)) {
          if (record.output || record.account || receiptDigests.length) throw new BindingError('binding_mismatch');
          expected = { ...record.input, heldPageStart: record.input.partition, phase: 'scan' };
        } else if (record.output) {
          const project = repairProjectionState(record, mixed || stockSubjectRepairAdvance(cut, originalSubject));
          if (
            project.subject === null ||
            !record.output.request ||
            record.output.request.inputLimit !== row.input_limit ||
            encode(record.output.request.frontier) !== encode(project.projection)
          )
            throw new BindingError('owner_unavailable');
          const page = await readRetainedPublicFilterProjectionPage(
            db,
            {
              identity: {
                bootstrap: nativeId(input.bootstrap),
                execution: input.execution,
                predecessor: input.predecessor,
              },
              subject: project.subject,
              meaning: { digest: cut.definition.meaning.digest },
              inputLimit: row.input_limit,
              frontier: project.projection,
            },
            { deadline },
          );
          if (!page) throw new BindingError('owner_unavailable');
          if (page.status !== 'progress' && page.status !== 'complete')
            throw new BindingError(page.status === 'changed' ? 'binding_mismatch' : 'owner_unavailable');
          // Charge this original-page verification, rather than replaying the
          // historical producer's SQL/Access accounting from its serialized page.
          cost.candidates += page.records.length;
          cost.inputKeys += page.repairLocators.length;
          const currentDigests = page.repairLocators.map((locator) => hash(encode(locator)));
          if (
            projectionDigest(page) !== record.output.digest ||
            encode(page.source) !== encode(record.output.source) ||
            encode(page.frontier) !== encode(record.output.frontier) ||
            !isDeepStrictEqual(currentDigests, receiptDigests)
          )
            throw new BindingError('binding_mismatch');
          // An independently verified, complete page can outlive its required head.
          // This hint is private to the failed settlement, never serving or ACK evidence.
          const repair =
            proof &&
            'representation' in cut.definition.capture &&
            cut.definition.capture.populationCoverage &&
            page.status === 'complete'
              ? captureBookProjectionRepair()
              : undefined;
          if (
            !(await retainedPublicFilterProjectionDependenciesCurrent(
              db,
              { page, meaning: { digest: cut.definition.meaning.digest } },
              { deadline },
              (partition, epoch, position) => {
                if (
                  repair?.pool === pool &&
                  repair.bootstrap === input.bootstrap &&
                  isDeepStrictEqual(repair.consumer, input.queried.consumer)
                )
                  repair.displace({
                    observation: input.queried.snapshot.observation,
                    execution: input.execution,
                    partition,
                    epoch,
                    position,
                  });
              },
            ))
          )
            throw new BindingError('owner_unavailable');
          const settlement =
            proof &&
            stockSubjectRepairAdvance(cut, originalSubject) &&
            input.queried.snapshot.kind === 'prepared' &&
            page.status === 'complete' &&
            page.repairLocators.length > 0
              ? input.queried.consumer
              : undefined;
          await currentRepairHome(input.bootstrap, input.execution, project, page.source, db, settlement);
          // Every locator shares this verified page and its currentness checks.
          repairs = page.repairLocators.map((locator) =>
            producedRepair(input.bootstrap, input.execution, step, page, locator),
          );
          expected =
            page.status === 'complete'
              ? project.resumeBridge
                ? resumeCreationBridge(project)
                : {
                    ...project,
                    subject: null,
                    phase: 'scan',
                    projection: null,
                    version: null,
                  }
              : { ...project, projection: record.output.frontier };
        } else if (record.account) {
          if (
            !('representation' in cut.definition.capture) ||
            record.input.owner !== 'accounts' ||
            record.input.phase !== 'account' ||
            record.input.subject !== record.account.id ||
            receiptDigests.length !== 0
          )
            throw new BindingError('binding_mismatch');
          let current: AccountDiscoveryRepairObservation | undefined;
          if (scope?.accounts?.ids.includes(record.account.id)) {
            const batch = scope.accounts;
            batch.observations ??= await ports.access.readAccountRepairs(db, batch.ids, { deadline });
            current = batch.observations.get(record.account.id);
          } else current = await ports.access.readAccountRepair(db, record.account.id, { deadline });
          if (
            !current ||
            !(proof
              ? retainedAccountDiscoveryRepairCurrent(record.account, current)
              : isDeepStrictEqual({ ...current, position: record.account.position }, record.account)) ||
            record.account.head.partition !== record.input.partition ||
            record.account.head.epoch !== record.input.epoch
          )
            throw new BindingError('configuration_changed');
          expected = record.input.resumeBridge
            ? resumeCreationBridge(record.input)
            : record.input.resumeAccountScan
              ? resumeAccountScan(record.input)
              : { ...record.input, subject: null, phase: 'scan' };
        } else if (record.input.phase === 'window' || record.input.phase === 'bridge') {
          if (
            receiptDigests.length !== 0 ||
            record.input.partition >= 4096 ||
            (record.input.phase === 'bridge' && record.windowBatch !== undefined) ||
            (record.input.phase === 'window' &&
              !record.windowBatch &&
              (!record.next.bridge || record.next.phase !== 'bridge'))
          )
            throw new BindingError('binding_mismatch');
          if (record.input.phase === 'window' && record.windowBatch) {
            const accounts = 'representation' in cut.definition.capture;
            if (record.windowBatch.through !== undefined && !accounts && !boundSubjectPublication(cut, input))
              throw new BindingError('binding_mismatch');
            const scanned =
              record.input.heldBirth !== undefined
                ? await scanHeldCreationWindows(
                    input.bootstrap,
                    record.input,
                    row.input_limit,
                    db,
                    { deadline },
                    cost,
                    record,
                  )
                : record.windowBatch.through === undefined
                  ? await scanCreationWindows(input.bootstrap, record.input, row.input_limit, db, cost, record)
                  : await scanIrrelevantCreationPrefix(
                      input.bootstrap,
                      record.input,
                      row.input_limit,
                      db,
                      { deadline },
                      cost,
                      accounts,
                      record.windowBatch,
                    );
            if (!scanned) throw new BindingError('owner_unavailable');
            expected = scanned.next;
            expectedWindowBatch = scanned.batch;
          } else {
            if (
              record.bridgeEvents !== undefined &&
              !admitsRepairHomeBatch(cut, subjectPublication) &&
              !admitsPreparedSubjectEvents(cut, row.input_limit)
            )
              throw new BindingError('binding_mismatch');
            const bridge = await advanceCreationBridge(
              input.bootstrap,
              record.input,
              db,
              { deadline },
              'representation' in cut.definition.capture,
              cost,
              { inputLimit: row.input_limit, batch: false, subjectRange: subjectPublication, retained: record },
            );
            expected = bridge.next;
            expectedBridgeEvents = bridge.receipt;
          }
        } else if ((record.input.phase !== 'scan' && record.input.phase !== 'advance') || receiptDigests.length !== 0) {
          throw new BindingError('owner_unavailable');
        } else if (record.input.phase === 'scan') {
          const state = record.input;
          if (
            state.partition < 0 ||
            state.partition >= 4096 ||
            !Number.isInteger(state.partition) ||
            state.subject !== null ||
            state.projection !== null ||
            state.bridge ||
            state.resumeBridge ||
            state.resumeAccountScan
          )
            throw new BindingError('binding_mismatch');
          if (record.scan) {
            if (record.scan.kind !== (state.owner === 'accounts' ? 'accounts' : 'semantic'))
              throw new BindingError('binding_mismatch');
            if (record.scan.kind === 'accounts') {
              const scanned = await scanAccountHomes(state, row.input_limit, db, cost);
              expected = scanned.next;
              expectedScan = scanned.receipt;
            } else {
              const scanned = await scanSemanticHomes(
                bootstrapId,
                { deadline },
                state,
                row.input_limit,
                db,
                cost,
                mixed,
                record,
                false,
                mixed || stockSubjectRepairAdvance(cut, originalSubject) || preparedStatementFacet(cut)
                  ? cut.definition.meaning.digest
                  : undefined,
              );
              expected = scanned.next;
              expectedScan = scanned.receipt;
              expectedWindowBatch = scanned.windowBatch;
            }
          } else {
            const owner = await readPartition(db, state.partition);
            if (!owner || owner.writeState !== 'active' || (state.epoch !== null && state.epoch !== owner.epoch))
              throw new BindingError('configuration_changed');
            const base = { ...state, epoch: owner.epoch };
            if (state.owner === 'accounts') {
              expected = await nextAccountRepair(base, db, cost);
            } else {
              const key = await nativeSourceQuery(db, repairKeys, {
                partition_no: state.partition,
                after_route: state.after?.route ?? state.partition * 16,
                after_id: state.after?.id ?? '00000000-0000-0000-0000-000000000000',
              });
              if (!uuid.test(record.next.advance)) throw new BindingError('binding_mismatch');
              expected = key
                ? {
                    ...base,
                    subject: key.subject_id,
                    after: { route: key.route, id: key.subject_id },
                    phase: 'advance',
                    advance: record.next.advance,
                    version: null,
                    projection: null,
                  }
                : {
                    ...base,
                    partition: state.partition + 1,
                    after: null,
                    epoch: null,
                  };
            }
          }
        } else if (record.input.phase === 'advance') {
          const route = record.input.subject === null ? null : routeOf(record.input.subject);
          if (
            route === null ||
            partitionOf(route) !== record.input.partition ||
            record.input.epoch === null ||
            record.next.phase !== 'project' ||
            record.next.epoch !== record.input.epoch ||
            record.next.version === null
          )
            throw new BindingError('binding_mismatch');
          const advancement = await nativeSourceQuery(db, repairVersion, {
            partition_no: record.input.partition,
            bootstrap: bootstrapId,
            execution: input.execution,
            step: record.input.advance,
            route,
            subject_id: record.input.subject!,
          });
          const owner = await readPartition(db, record.input.partition);
          if (
            !advancement ||
            advancement.transaction_id === null ||
            advancement.native_xid === null ||
            advancement.owner_epoch !== record.input.epoch ||
            BigInt(advancement.position) !== record.next.version ||
            (record.input.bridgeThrough !== undefined && record.next.version < record.input.bridgeThrough) ||
            !owner ||
            owner.writeState !== 'active' ||
            owner.epoch !== advancement.owner_epoch
          )
            throw new BindingError('owner_unavailable');
          expected = {
            ...record.input,
            epoch: owner.epoch,
            version: BigInt(advancement.position),
            phase: 'project',
          };
          if (record.input.bridgeThrough !== undefined) {
            if (!subjectPublication || !record.input.resumeBridge) throw new BindingError('binding_mismatch');
            subject = {
              subject: record.input.subject!,
              partition: record.input.partition,
              epoch: owner.epoch,
              position: record.input.bridgeThrough,
            };
          }
        }
        if (
          !expected ||
          encode(expected) !== encode(record.next) ||
          encode(expectedScan ?? null) !== encode(record.scan ?? null) ||
          encode(expectedWindowBatch ?? null) !== encode(record.windowBatch ?? null) ||
          encode(expectedBridgeEvents ?? null) !== encode(record.bridgeEvents ?? null)
        )
          throw new BindingError('binding_mismatch');
        const current = await loadBootstrap(input.bootstrap, db, cut.definition);
        if (
          current.row.state !== 'adopted' ||
          current.row.queried !== cut.row.queried ||
          !isDeepStrictEqual(current.definition, cut.definition)
        )
          throw new BindingError('configuration_changed');
        const closedWindow = closedCreationBridge(record);
        const closedHome =
          closedWindow?.partition ??
          (record.windowBatch && record.windowBatch.count > 0 ? record.windowBatch.from : undefined);
        const page = {
          step,
          predecessor: row.predecessor,
          state: row.state,
          complete: row.complete,
          inputLimit: row.input_limit,
          digests: row.repair_locator_digests!,
          ...(closedHome === undefined ? {} : { closedHome }),
        };
        if (proof) {
          if (
            (closedHome !== undefined && proof.verified_home !== closedHome) ||
            proof.verified_root !== publicFilterRepairPageRoot(proof.predecessor_root ?? chain.binding, page)
          )
            throw new BindingError('binding_mismatch');
        } else {
          const alreadyVerified =
            originalSubject &&
            link?.linked === true &&
            !row.complete &&
            subjectHomeScan(record.input) &&
            record.scan?.kind === 'semantic';
          await retainPublicFilterRepairVerification(
            db,
            chain,
            { ...page, alreadyVerified },
            { deadline },
            (controls) => {
              cost.rows += controls.rows;
              cost.dependencyPoints += controls.rows;
              cost.inputKeys += controls.keys;
              cost.bytes += controls.bytes;
              cost.frontierWrites += controls.frontierWrites ?? 0;
            },
          );
        }
        const result = {
          status: 'verified' as const,
          step,
          predecessor: row.predecessor,
          frontier: row.complete ? null : step,
          complete: row.complete,
          receipts: receiptDigests.map((locatorDigest) => ({
            bootstrap: input.bootstrap,
            execution: input.execution,
            step,
            locatorDigest,
          })),
          cost,
        };
        if (repairs.length === receiptDigests.length)
          publicFilterRepairEvidence.set(result, {
            binding: bootstrapBinding,
            evidence: {
              repairs,
              account: record.account ?? null,
              ...(subject ? { subject } : {}),
              ...(!scope &&
              record.input.heldBirth === undefined &&
              subjectPublication &&
              record.scan?.kind === 'semantic' &&
              !record.scan.emptyBooks &&
              subjectHomeScan(record.next)
                ? {
                    nextScan: {
                      // Two full home reads, two exact custody joins, and keyed
                      // predecessor, intent, proof, checkpoint and release work.
                      inputKeys: 2 * repairHomeBatchLimit + 2 * joined.cost.inputKeys + 128,
                      // The same immutable join bodies can be read twice. Also
                      // cover the live bootstrap probes and two bounded scan
                      // results, state records, SQL and Search control traffic.
                      bytes: 4 * joined.cost.bytes + 128 * 1024,
                    },
                  }
                : {}),
            },
          });
        return result;
      });
      if (!reportRefusal) return pending;
      const identity = {
        observation: input.queried.snapshot.observation,
        execution: input.execution,
        predecessor: input.predecessor,
      };
      return pending.then(
        (result) => {
          if (result.status !== 'verified')
            reportRefusal({ ...identity, status: result.status, reason: result.reason });
          return result;
        },
        (error) => {
          reportRefusal({ ...identity, status: 'exception' });
          throw error;
        },
      );
    },
    async readRepairReceipt(request, context) {
      // Copy data fields only: neither an in-process brand nor its deserialized absence is evidence.
      const receipt: NativeSourceRepairLocator = {
        bootstrap: request.receipt.bootstrap,
        execution: request.receipt.execution,
        step: request.receipt.step,
        locatorDigest: request.receipt.locatorDigest,
      };
      const queried = structuredClone(request.queried),
        execution = request.execution,
        deadline = context.deadline;
      return run({ deadline }, async (cost, db) => {
        if (
          receipt.execution !== execution ||
          !uuid.test(receipt.step) ||
          !/^[0-9a-f]{64}$/.test(receipt.locatorDigest)
        )
          throw new BindingError('binding_mismatch');
        // Preparation stays acyclic: this is basic immutable Search custody, never its settlement reader.
        const joined = await joinNative({ queried, execution }, { deadline }, 'repair');
        addCost(cost, joined.cost);
        if (joined.status !== 'joined') return { ...joined, cost };
        const cut = await loadBootstrap(receipt.bootstrap, db, joined.definition);
        if (
          cut.row.state !== 'adopted' ||
          cut.row.queried !== joined.queried.snapshot.observation ||
          encode(cut.bootstrap.covered) !== encode(joined.covered)
        )
          throw new BindingError('binding_mismatch');
        const row = await nativeSourceQuery(db, repairState, {
          bootstrap: nativeId(receipt.bootstrap),
          execution,
          step: receipt.step,
        });
        if (!row || row.receipt_protocol !== 1 || row.input_limit === null) throw new BindingError('owner_unavailable');
        const receiptDigests = unpackRepairLocatorDigests(row.repair_locator_digests, row.input_limit);
        const record = decode<RepairRecord>(row.state);
        if (!record.output || row.complete) throw new BindingError('binding_mismatch');
        const project = repairProjectionState(
          record,
          'representation' in cut.definition.capture ||
            stockSubjectRepairAdvance(cut, boundSubjectPublication(cut, { execution, queried: joined.queried })),
        );
        // Resolve the exact original native projection input and allowance. A freshly generated build,
        // changed continuation, newer Source position or equivalent caller body fails the digest check.
        const page = await readRetainedPublicFilterProjectionPage(
          db,
          {
            identity: {
              bootstrap: nativeId(receipt.bootstrap),
              execution: execution,
              predecessor: row.predecessor,
            },
            subject: project.subject!,
            meaning: { digest: cut.definition.meaning.digest },
            inputLimit: row.input_limit,
            frontier: project.projection,
          },
          { deadline },
        );
        if (!page) throw new BindingError('owner_unavailable');
        if (page.status !== 'progress' && page.status !== 'complete')
          throw new BindingError(page.status === 'changed' ? 'binding_mismatch' : 'owner_unavailable');
        cost.candidates += page.records.length;
        cost.inputKeys += page.repairLocators.length;
        if (
          projectionDigest(page) !== record.output.digest ||
          encode(page.source) !== encode(record.output.source) ||
          encode(page.frontier) !== encode(record.output.frontier) ||
          !isDeepStrictEqual(
            page.repairLocators.map((locator) => hash(encode(locator))),
            receiptDigests,
          )
        )
          throw new BindingError('binding_mismatch');
        const locator = page.repairLocators.find((candidate) => hash(encode(candidate)) === receipt.locatorDigest);
        if (!locator) throw new BindingError('binding_mismatch');
        // Validate original retained foreign heads, then recheck local native authority
        // after releasing those homes. No newly produced page can replace the original.
        if (
          !(await retainedPublicFilterProjectionDependenciesCurrent(
            db,
            {
              page,
              meaning: { digest: cut.definition.meaning.digest },
            },
            { deadline },
          ))
        )
          throw new BindingError('owner_unavailable');
        await currentRepairHome(receipt.bootstrap, execution, project, page.source, db);
        const current = await loadBootstrap(receipt.bootstrap, db);
        if (
          current.row.state !== 'adopted' ||
          current.row.queried !== cut.row.queried ||
          !isDeepStrictEqual(current.definition, cut.definition)
        )
          throw new BindingError('configuration_changed');
        return {
          status: 'verified' as const,
          repair: producedRepair(receipt.bootstrap, execution, receipt.step, page, locator),
          cost,
        };
      });
    },
    async begin(request, context) {
      const result = await beginRetained(request, context);
      return result.status === 'preparing' || result.status === 'repairing'
        ? fail('owner_unavailable', result.cost)
        : result;
    },
    async adopt(request, context) {
      const input = structuredClone(request),
        deadline = context.deadline;
      const joined = await joinNativeCut({ queried: input.queried }, { deadline }, 'serve');
      if (joined.status !== 'joined') return joined;
      return run({ deadline }, async (cost, db) => {
        addCost(cost, joined.cost);
        const cut =
          input.bootstrap === joined.cut.bootstrap.id
            ? joined.cut
            : await loadBootstrap(input.bootstrap, db, joined.definition);
        if (
          encode(joined.covered) !== encode(cut.bootstrap.covered) ||
          joined.definition.readDefinition !== cut.definition.readDefinition ||
          encode(joined.queried.consumer) !== encode(cut.bootstrap.consumer) ||
          joined.queried.snapshot.kind !== cut.bootstrap.snapshot
        )
          throw new BindingError('binding_mismatch');
        if (
          !(await nativeSourceQuery(db, adoptBootstrap, {
            bootstrap: cut.row.bootstrap,
            observation: joined.queried.snapshot.observation,
          }))
        )
          throw new BindingError('binding_mismatch');
        return {
          status: 'adopted' as const,
          bootstrap: cut.bootstrap,
          queried: joined.queried,
          cost,
        };
      });
    },
    async fenceExpiredRegistration({ bootstrap, registration, work }, context) {
      return run(context, async (cost, db) => {
        const retained = decode<{
          registration: { partition: number; id: string };
          bootstrap: { id: string };
          adopted: boolean;
          queried: PublicFilterQueriedObservation | null;
          materializing: PublicFilterQueriedObservation | null;
        }>(work);
        const q = retained.queried;
        const pit = retained.materializing;
        const original = q ?? pit;
        if (
          !original ||
          retained.adopted ||
          retained.registration.partition !== 0 ||
          retained.registration.id !== registration ||
          retained.bootstrap.id !== bootstrap ||
          (q?.snapshot.kind === 'prepared' && (q.snapshot.build !== bootstrap || q.snapshot.generation !== 1n)) ||
          (pit && (pit.snapshot.kind !== 'pit' || !isDeepStrictEqual(pit.consumer, original.consumer)))
        )
          throw new BindingError('binding_mismatch');
        // Lock the original claim and expired observation. A competing adoption updates the same
        // Source row. After this barrier it cannot publish the cut, even if Search closes in another process.
        const row = await db.query(
          `/* semantic.native-keyed:${q ? '7:15:1' : '10:25:1'} */
           WITH claim AS MATERIALIZED (
             SELECT b.bootstrap FROM semantic.public_filter_bootstrap b
             JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch AND p.write_state='active'
             JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(b.partition_no,$2)
             JOIN search.public_filter_observation o ON (o.partition_no,o.registration,o.observation)=(r.partition_no,r.id,$5)
             WHERE (b.partition_no,b.bootstrap)=(0,$1) AND b.state IN ('begun','aborting') AND b.queried IS NULL
               AND b.publication_job IS NULL AND b.consumer=$8 AND b.snapshot_kind=$9
               AND ${
                 q
                   ? 'b.coverage_publication IS NOT NULL'
                   : `b.coverage_publication IS NULL
                 AND b.publication_observation IS NULL AND b.publication_execution IS NULL
                 AND r.physical_target=$13 AND NOT EXISTS (
                   SELECT FROM search.generation_publication j
                   WHERE (j.partition_no,j.physical_target,j.consumer)=(r.partition_no,r.physical_target,$14::jsonb))
                 AND NOT EXISTS (
                   SELECT FROM search.public_filter_prepared h WHERE
                     (h.partition_no,h.registration,h.build,h.generation)=(r.partition_no,r.id,$3,1)
                     AND h.population_job IS NOT NULL)
                 AND NOT EXISTS (
                   SELECT FROM search.public_filter_observation prepared WHERE
                     (prepared.partition_no,prepared.registration,prepared.prepared_build,prepared.prepared_generation)
                     =(r.partition_no,r.id,$3,1) AND prepared.state='open')`
               }
               AND r.state='active' AND r.consumer_bootstrap=$3 AND r.consumer_work=$4
               AND o.queried=$6 AND o.covered=$7 AND o.expires_at<=$10 AND o.consumer_work IS NULL
               AND ($11::text IS NULL OR EXISTS (
                 SELECT FROM search.public_filter_observation m
                 WHERE (m.partition_no,m.registration,m.observation)=(r.partition_no,r.id,$11)
                   AND m.covered=o.covered AND m.queried=$12 AND m.consumer_work IS NULL
                   AND (m.state='closed' OR m.expires_at<=$10)))
             FOR UPDATE OF b,r,o
           ) UPDATE semantic.public_filter_bootstrap b SET state='aborting' FROM claim
             WHERE (b.partition_no,b.bootstrap)=(0,claim.bootstrap) RETURNING b.bootstrap`,
          [
            nativeId(bootstrap),
            registration,
            bootstrap,
            work,
            original.snapshot.observation,
            ports.search.encodeState(original),
            ports.search.encodeState({ observation: bootstrap }),
            encode(original.consumer),
            q?.snapshot.kind ?? 'prepared',
            Date.now(),
            q && pit ? pit.snapshot.observation : null,
            q && pit ? ports.search.encodeState(pit) : null,
            ...(q ? [] : [original.consumer.physicalTarget, original.consumer]),
          ],
        );
        return { status: row.rowCount === 1 ? ('fenced' as const) : ('pending' as const), cost };
      });
    },
    async releaseAdoptedRegistration(request, context) {
      const { bootstrap, registration, observation, work } = request;
      return run({ deadline: context.deadline }, async (cost, db) => {
        const id = nativeId(bootstrap);
        const previous = decode<{
          registration: { partition: number; id: string };
          bootstrap: { id: string };
          queried: PublicFilterQueriedObservation | null;
          adopted: boolean;
          materializing?: unknown;
          execution?: unknown;
          dispatch?: unknown;
          frontier?: unknown;
          repair?: unknown;
          repairPage?: unknown;
          records?: readonly unknown[];
          projectionSource?: unknown;
          rounds?: number;
          charged?: number;
        }>(work);
        if (
          previous.registration.partition !== 0 ||
          previous.registration.id !== registration ||
          previous.bootstrap.id !== bootstrap ||
          previous.queried?.snapshot.observation !== observation
        )
          throw new BindingError('binding_mismatch');
        // The independent observation may already have consumed a page. Never overwrite it.
        // An expired, unclaimed observation still owns the exact adopted work and its erasure locator.
        const result = await db.query(
          `/* semantic.native-keyed:8:12:2 */
           WITH claimed AS MATERIALIZED (
             SELECT r.partition_no,r.id,o.state,o.expires_at,o.consumer_work,o.consumer_bootstrap
             FROM semantic.public_filter_bootstrap b
             JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch AND p.write_state='active'
             JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(b.partition_no,$2)
             JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(r.partition_no,b.queried)
             WHERE (b.partition_no,b.bootstrap)=(0,$1) AND b.queried=$3 AND b.state='adopted'
               AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL AND b.consumer=$8
               AND r.state='active' AND r.consumer_bootstrap=$4 AND r.consumer_work=$5 AND o.registration=r.id
             FOR UPDATE OF r,o
           ), moved AS (
             UPDATE search.public_filter_observation o SET consumer_bootstrap=$4,consumer_work=$6
             FROM claimed c WHERE (o.partition_no,o.registration,o.observation)=(c.partition_no,c.id,$3)
               AND c.state='open' AND c.expires_at<=$7 AND c.consumer_work IS NULL AND c.consumer_bootstrap IS NULL
             RETURNING o.registration
           )
           UPDATE search.public_filter_registration r SET consumer_bootstrap=NULL,consumer_work=NULL
           FROM claimed c WHERE (r.partition_no,r.id)=(c.partition_no,c.id) AND
             ((c.consumer_bootstrap=$4 AND c.consumer_work IS NOT NULL) OR EXISTS (SELECT FROM moved)
               OR (c.state='closed' AND c.consumer_work IS NULL AND c.consumer_bootstrap IS NULL))
           RETURNING (SELECT count(*)::integer FROM moved) AS transferred`,
          [
            id,
            registration,
            observation,
            bootstrap,
            work,
            previous.adopted ? work : encode({ ...previous, adopted: true }),
            Date.now(),
            encode(previous.queried.consumer),
          ],
        );
        if (result.rowCount === 1) {
          cost.frontierWrites += 1 + Number(result.rows[0]!.transferred);
          return { status: 'released' as const, cost };
        }
        if (
          previous.adopted !== false ||
          previous.queried.snapshot.kind !== 'pit' ||
          previous.materializing != null ||
          previous.execution != null ||
          previous.dispatch != null ||
          previous.frontier != null ||
          previous.repair != null ||
          previous.repairPage != null ||
          previous.projectionSource != null ||
          previous.records?.length ||
          previous.rounds ||
          previous.charged
        )
          return { status: 'pending' as const, cost };
        // Two interrupted openers can leave different physical PITs on the same original cut.
        // Retire both expired, unclaimed observations under their own native IDs before clearing the registration.
        const split = await db.query<{ closing: string[]; writes: number; released: boolean }>(
          retireSplitObservations,
          [
            id,
            registration,
            observation,
            bootstrap,
            work,
            ports.search.encodeState(previous.queried),
            encode(previous.queried.consumer),
            ports.search.encodeState({ observation: bootstrap }),
            Date.now(),
            ports.search.encodeConsumer(previous.queried.consumer),
            previous.queried.consumer.incarnation,
          ],
        );
        const retired = split.rows[0];
        if (!retired) return { status: 'pending' as const, cost };
        cost.frontierWrites += retired.writes + Number(retired.released);
        if (retired.released) return { status: 'released' as const, cost };
        return {
          status: 'closing' as const,
          observations: retired.closing.map((value) => ports.search.decodeState<PublicFilterQueriedObservation>(value)),
          cost,
        };
      });
    },
    async abort(request, context) {
      const id = request.bootstrap;
      return run(context, async (cost, db) => {
        const cut = await loadBootstrap(id, db);
        if (request.closedPreparation) {
          // Release this exact unadopted request and its registration in one commit.
          // A replacement has its own build UUID and cannot consume old segments.
          const closed = request.closedPreparation;
          const work = decode<{
            bootstrap: { id: string };
            registration: { id: string };
            adopted: boolean;
            queried: PublicFilterQueriedObservation | null;
            materializing: PublicFilterQueriedObservation | null;
          }>(closed.work);
          const original = work.materializing ?? work.queried;
          const ordinary = !closed.populationJob && cut.row.coverage_publication === null;
          if (closed.populationJob) {
            requirePopulationBaseline(cut.row);
            if (
              work.queried ||
              !work.materializing ||
              cut.row.coverage_publication !== null ||
              cut.row.publication_job !== null ||
              cut.row.state !== 'begun'
            )
              throw new BindingError('binding_mismatch');
          }
          if (
            work.adopted !== false ||
            work.bootstrap.id !== id ||
            work.registration.id !== closed.registration ||
            !original ||
            (ordinary && (work.queried !== null || !work.materializing)) ||
            original.snapshot.observation !== closed.observation ||
            (work.materializing && work.materializing.snapshot.kind !== 'pit') ||
            (work.queried && !isDeepStrictEqual(work.queried.consumer, cut.bootstrap.consumer)) ||
            !isDeepStrictEqual(original.consumer, cut.bootstrap.consumer)
          )
            throw new BindingError('binding_mismatch');
          const result = await db.query(
            `/* semantic.native-keyed:${closed.populationJob ? '50:67:19' : ordinary ? '47:61:19' : '43:49:19'} */
             WITH owned AS MATERIALIZED (
               SELECT b.bootstrap,r.id FROM semantic.public_filter_bootstrap b
               JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch AND p.write_state='active'
               JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(b.partition_no,$2)
               JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(r.partition_no,$3)
               WHERE (b.partition_no,b.bootstrap)=(0,$1) AND b.queried IS NULL
                 AND b.publication_job IS NULL AND ${
                   closed.populationJob
                     ? 'b.coverage_publication IS NULL AND search.private_population_build($8::uuid,$2,$4,$9::jsonb)'
                     : ordinary
                       ? `b.coverage_publication IS NULL AND b.state='aborting'
                        AND b.publication_observation IS NULL AND b.publication_execution IS NULL
                        AND o.queried=$8 AND o.covered=$9 AND o.expires_at<=$10 AND o.consumer_work IS NULL
                        AND r.physical_target=$11 AND NOT EXISTS (SELECT FROM search.generation_publication j
                          WHERE (j.partition_no,j.physical_target,j.consumer)=(r.partition_no,r.physical_target,$12::jsonb))
                        AND NOT EXISTS (SELECT FROM search.public_filter_prepared h
                          WHERE (h.partition_no,h.registration,h.build,h.generation)=(r.partition_no,r.id,$4,1)
                            AND h.population_job IS NOT NULL)`
                       : 'b.coverage_publication IS NOT NULL'
                 }
                 AND (($6::text IS NULL AND b.state='${ordinary ? 'aborting' : 'begun'}' AND b.snapshot_kind='prepared')
                   OR (b.state='aborting' AND EXISTS (SELECT FROM search.public_filter_observation q
                       WHERE (q.partition_no,q.registration,q.observation)=(r.partition_no,r.id,$6)
                         AND q.state='closed' AND q.queried=$7)))
                 AND r.consumer_bootstrap=$4 AND r.consumer_work=$5 AND r.state='active'
                 AND o.registration=r.id AND o.state='closed' AND NOT EXISTS (
                   SELECT FROM search.public_filter_observation prepared
                   WHERE (prepared.partition_no,prepared.registration,prepared.prepared_build,prepared.prepared_generation)
                     =(0,r.id,$4,1) AND prepared.state='open'
                 )
               FOR UPDATE OF b,r
             ), batch AS MATERIALIZED (
               SELECT s.raw_ordinal FROM owned JOIN search.public_filter_preparation_segment s
                 ON (s.partition_no,s.registration,s.build,s.generation)=(0,owned.id,$4,1)
               ORDER BY s.raw_ordinal LIMIT 17
             ), cleared AS (
               DELETE FROM search.public_filter_preparation_segment s USING owned
               WHERE (s.partition_no,s.registration,s.build,s.generation)=(0,owned.id,$4,1)
                 AND s.raw_ordinal IN (SELECT raw_ordinal FROM batch ORDER BY raw_ordinal LIMIT 16)
               RETURNING s.raw_ordinal
             ), finished AS (
               SELECT owned.* FROM owned WHERE (SELECT count(*) FROM batch)=(SELECT count(*) FROM cleared)
             ), header AS (
               DELETE FROM search.public_filter_prepared p USING finished
               WHERE (p.partition_no,p.registration,p.build,p.generation)=(0,finished.id,$4,1)
               RETURNING p.registration
             ), aborted AS (
               UPDATE semantic.public_filter_bootstrap b SET state='aborted' FROM finished
               WHERE (b.partition_no,b.bootstrap)=(0,finished.bootstrap) RETURNING finished.id
             ) UPDATE search.public_filter_registration r SET consumer_work=NULL,consumer_bootstrap=NULL
               FROM aborted WHERE (r.partition_no,r.id)=(0,aborted.id) RETURNING r.id`,
            [
              cut.row.bootstrap,
              closed.registration,
              closed.observation,
              id,
              closed.work,
              work.queried?.snapshot.observation ?? null,
              work.queried ? ports.search.encodeState(work.queried) : null,
              ...(closed.populationJob ? [closed.populationJob, cut.bootstrap.consumer] : []),
              ...(ordinary
                ? [
                    ports.search.encodeState(original),
                    ports.search.encodeState({ observation: id }),
                    Date.now(),
                    original.consumer.physicalTarget,
                    original.consumer,
                  ]
                : []),
            ],
          );
          return { status: result.rowCount === 1 ? ('aborted' as const) : ('pending' as const), cost };
        }
        const result = await nativeSourceQuery(db, abortBootstrap, { bootstrap: cut.row.bootstrap });
        if (!result) throw new BindingError('configuration_changed');
        // Search's public lookup cannot distinguish closed from unknown/expired/uncertain native custody.
        // Persist the barrier and retain the cut; neither a timeout nor observation_lost proves closure.
        return {
          status: result.state === 'aborted' ? ('aborted' as const) : ('pending' as const),
          cost,
        };
      });
    },
    async recover(request, context) {
      const id = request.bootstrap,
        deadline = context.deadline;
      return run({ deadline }, async (cost, db) => {
        const cut = await recoverBootstrap(id, db);
        if (cut.row.state === 'capturing') {
          const pending = { status: 'pending' as const, cost };
          pendingCuts.set(pending, { deadline, cut });
          return pending;
        }
        if (cut.row.state === 'aborting' || cut.row.state === 'aborted') return { status: 'pending' as const, cost };
        // Search may have committed retain/open before the caller crashed before adoption.
        // Resolve its actual owner record; an absent/uncertain observation never proves no physical effect.
        const native = await ports.search.readGenerationPublicationCustody(
          pool,
          cut.bootstrap.consumer,
          0,
          { deadline },
          cut.row.queried ?? cut.row.publication_observation ?? undefined,
          { bootstrap: cut.bootstrap.covered, snapshot: cut.bootstrap.snapshot },
        );
        addCost(cost, native.cost);
        if (!('definition' in native)) return { ...native, cost };
        requireSameDefinition(cut.definition, native.definition);
        if (native.queried === null) {
          if (cut.row.state !== 'begun' || cut.row.queried !== null) return { status: 'pending' as const, cost };
          if (cut.row.coverage_publication) await requireServingCoverage(cut, db);
          else if (!cut.row.coverage_sealed) return { status: 'pending' as const, cost };
          return {
            status: 'begun' as const,
            bootstrap: cut.bootstrap,
            queried: null,
            cost,
          };
        }
        const joined = await binding.join({ queried: native.queried }, { deadline });
        addCost(cost, joined.cost);
        if (joined.status !== 'joined') return { ...joined, cost };
        if (encode(joined.covered) !== encode(cut.bootstrap.covered)) return { status: 'pending' as const, cost };
        if (
          !(await nativeSourceQuery(db, adoptBootstrap, {
            bootstrap: cut.row.bootstrap,
            observation: joined.queried.snapshot.observation,
          }))
        )
          throw new BindingError('binding_mismatch');
        return {
          status: 'adopted' as const,
          bootstrap: cut.bootstrap,
          queried: joined.queried,
          cost,
        };
      });
    },
    async repairPage(request, context) {
      const input = structuredClone(request),
        deadline = context.deadline;
      if (!Number.isInteger(input.inputLimit) || input.inputLimit < 1 || input.inputLimit > 256)
        throw new RangeError('Repair inputLimit must be 1 through 256');
      const joined = await joinNativeCut(
        { queried: input.queried, execution: input.execution },
        { deadline },
        'repair',
      );
      if (joined.status !== 'joined') return joined;
      return run({ deadline }, async (cost, db) => {
        addCost(cost, joined.cost);
        const { cut } = joined;
        if (
          cut.bootstrap.id !== input.bootstrap ||
          cut.row.state !== 'adopted' ||
          cut.row.queried !== joined.queried.snapshot.observation ||
          encode(cut.bootstrap.covered) !== encode(joined.covered)
        )
          throw new BindingError('binding_mismatch');
        if (
          input.homeLimit !== undefined &&
          (!Number.isInteger(input.homeLimit) ||
            input.homeLimit < input.inputLimit ||
            input.homeLimit > repairHomeBatchLimit ||
            !admitsRepairHomeBatch(cut, boundSubjectPublication(cut, input)))
        )
          throw new BindingError('binding_mismatch');
        if (cut.row.coverage_publication) throw new BindingError('owner_unavailable');
        return repairNative(cut.bootstrap, joined, input, db, cost, { deadline });
      });
    },
    settle: (input, context, spent) =>
      spent ? fundedSettlement(input, context, spent, false) : settleNative(input, context),
    settleMixed: (input, context, spent) => fundedSettlement(input, context, spent, true),
  };
  async function fundedSettlement(
    input: Parameters<PublicFilterSourceBootstrapBinding['settle']>[0],
    context: PublicFilterConsumerContext,
    spent: PublicFilterCost & Readonly<{ bytes: number }>,
    mixed: boolean,
  ) {
    if (
      !Number.isSafeInteger(spent.inputKeys) ||
      spent.inputKeys < 0 ||
      spent.inputKeys >= preparationInputLimit ||
      !Number.isSafeInteger(spent.bytes) ||
      spent.bytes < 0 ||
      spent.bytes >= 4 * 1024 * 1024
    )
      return fail('owner_unavailable');
    const original = publicFilterBindingCost();
    addCost(original, spent);
    return settleNative(input, context, original, mixed);
  }
  nativeRepairJoins.set(bootstrapBinding, (request, context) => joinNative(request, context, 'repair'));
  nativeRepairReadBatches.set(bootstrapBinding, async (input, context, read, accounts) => {
    const ids = accounts ? [...new Set(accounts.ids)] : [];
    const scope: RepairReadScope = {
      input: structuredClone(input),
      deadline: context.deadline,
      ...(ids.length > 0 && ids.length <= 50 && { accounts: { ids } }),
    };
    const result = await repairReadBatch.run(scope, read);
    const original = scope.accounts?.observations;
    if (accounts && original) {
      // Keep the shared Account snapshot current through the full verified run.
      // Core writer positions can advance without changing these Account facts.
      accounts.charge();
      const current = await run(context, async (cost, db) => ({
        status: 'observed' as const,
        observations: await ports.access.readAccountRepairs(db, ids, context),
        cost,
      }));
      accounts.charge(current.cost);
      if (current.status !== 'observed') throw new BindingError(current.reason);
      for (const [id, observation] of original) {
        if (!isDeepStrictEqual({ ...current.observations.get(id), position: observation.position }, observation))
          throw new BindingError('configuration_changed');
      }
    }
    return result;
  });
  nativeRepairStarts.set(bootstrapBinding, async (request, context) => {
    const result = await run(context, async (cost, db) => {
      const joined = await joinNative({ queried: request.queried }, context, 'repair');
      addCost(cost, joined.cost);
      if (joined.status !== 'joined') throw new BindingError(joined.reason);
      const cut = await loadBootstrap(request.bootstrap, db, joined.definition);
      if (
        !cut.row.coverage_sealed ||
        cut.row.coverage_after !== 4096 ||
        encode(cut.bootstrap.covered) !== encode(joined.covered)
      )
        throw new BindingError('binding_mismatch');
      const observation = joined.queried.snapshot.observation;
      const adopted = cut.row.state === 'adopted' && cut.row.queried === observation;
      if (request.publicationJob !== undefined) {
        requirePopulationBaseline(cut.row);
        const begun = cut.row.state === 'begun' && cut.row.queried === null;
        if (
          cut.bootstrap.snapshot !== 'prepared' ||
          (!adopted && !begun) ||
          (cut.row.publication_job !== null &&
            (cut.row.publication_job !== request.publicationJob ||
              cut.row.publication_observation !== observation ||
              cut.row.publication_execution !== request.publicationJob))
        )
          throw new BindingError('binding_mismatch');
        // Publication appends its original execution before Source pins and adopts
        // the tuple. Only the reconciled generation may start from this sealed cut.
        const consumer = joined.queried.consumer;
        const retained = await db.query(
          `/* semantic.native-keyed:1:1 */
           SELECT 1 FROM search.generation_publication
           WHERE (partition_no,job)=(0,$1::uuid) AND phase='reconciled' AND fence IS NULL
             AND consumer=$2::jsonb AND physical_target=$3 AND native_incarnation=$4
             AND source_home=0 AND binding->>'readDefinition'=$5
             AND (observation IS NULL OR observation=$6)`,
          [
            request.publicationJob,
            consumer,
            consumer.physicalTarget,
            consumer.incarnation,
            cut.definition.readDefinition,
            observation,
          ],
        );
        if (retained.rowCount !== 1) throw new BindingError('binding_mismatch');
      } else if (!adopted) {
        throw new BindingError('binding_mismatch');
      }
      // This is an original maintenance locator, not a clean population result.
      // It cannot authorize enumeration or renew an immutable served observation.
      return { status: 'start' as const, start: joined.covered, cost };
    });
    if (result.status !== 'start') throw new BindingError(result.reason);
    return result;
  });
  nativeAccountRepairs.set(bootstrapBinding, async (request, context) => {
    const result = await run(context, async (cost, db) => {
      const joined = await joinNative({ queried: request.queried, execution: request.execution }, context, 'repair');
      addCost(cost, joined.cost);
      if (joined.status !== 'joined') throw new BindingError(joined.reason);
      const cut = await loadBootstrap(request.bootstrap, db, joined.definition);
      if (
        cut.row.state !== 'adopted' ||
        cut.row.queried !== joined.queried.snapshot.observation ||
        encode(cut.bootstrap.covered) !== encode(joined.covered)
      )
        throw new BindingError('binding_mismatch');
      const row = await nativeSourceQuery(db, repairRead, {
        bootstrap: nativeId(request.bootstrap),
        execution: request.execution,
        predecessor: request.predecessor ?? '',
      });
      if (!row || row.receipt_protocol !== 1) throw new BindingError('owner_unavailable');
      const record = decode<RepairRecord>(row.state);
      if (!record.account) return { status: 'account' as const, account: null, cost };
      if (
        row.complete ||
        !('representation' in cut.definition.capture) ||
        record.input.owner !== 'accounts' ||
        record.input.phase !== 'account' ||
        record.input.subject !== record.account.id ||
        record.account.head.partition !== record.input.partition ||
        record.account.head.epoch !== record.input.epoch
      )
        throw new BindingError('binding_mismatch');
      const current = await ports.access.readAccountRepair(db, record.account.id, context);
      if (!isDeepStrictEqual({ ...current, position: record.account.position }, record.account))
        throw new BindingError('configuration_changed');
      const original = await loadBootstrap(request.bootstrap, db, joined.definition);
      if (original.row.state !== 'adopted' || original.row.queried !== cut.row.queried)
        throw new BindingError('configuration_changed');
      return { status: 'account' as const, account: record.account, cost };
    });
    if (result.status !== 'account') throw new BindingError(result.reason);
    return result;
  });
  nativeBookPageRestorations.set(bootstrapBinding, async (request, context) => {
    const q = structuredClone(request.queried);
    const releaseDigest = q.consumer.meaningDigest;
    if (releaseDigest !== null && q.snapshot.kind === 'pit') {
      const batch = bookBindingStep(
        'restore',
        bootstrapBinding,
        JSON.stringify([q.consumer.physicalTarget, q.consumer.incarnation, releaseDigest]),
        q.snapshot.observation,
        context.deadline,
        q,
        async (members, deadline) => {
          const result = await run({ deadline }, async (cost, db) => {
            const release = await readRelease(db, releaseDigest);
            if (!release || !Object.keys(release.types).length) throw new BindingError('definition_missing');
            const rows = await db.query<
              DefinitionRow & {
                id: string;
                bootstrap: string;
                covered: string;
                read_definition: string;
                definition: string;
                coverage_publication: string;
                coverage_generation: string;
                withdrawal_digest: string | null;
              }
            >(
              `WITH members AS (SELECT * FROM jsonb_to_recordset($1) i(id text,queried text,consumer text))
              SELECT i.id,b.bootstrap::text,o.covered,b.read_definition::text,r.definition,b.coverage_publication::text,b.coverage_generation::text,
                encode(sha256(convert_to(b.book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest,
                s.source_id::text,s.configuration::text,s.owner_epoch,d.release_digest,d.capture,d.dependency_keys
              FROM members i JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,i.id)
              JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,o.registration)
              JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(0,r.physical_target)
              JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,
                CASE WHEN o.consumer_bootstrap ~ '^0:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  THEN substring(o.consumer_bootstrap FROM 3)::uuid END)
              JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
              JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
              JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=b.owner_epoch AND p.epoch=s.owner_epoch
              WHERE o.queried=i.queried AND o.state='open' AND o.expires_at>$2 AND r.state='active'
                AND r.physical_target=$3 AND t.incarnation=$4 AND d.release_digest=$5 AND s.route_digest=$6
                AND b.consumer=i.consumer AND b.state='adopted' AND b.queried=i.id AND b.snapshot_kind='pit'
                AND b.coverage_publication IS NOT NULL AND b.coverage_generation IS NOT NULL`,
              [
                JSON.stringify(
                  members.map((q) => ({
                    id: q.snapshot.observation,
                    queried: ports.search.encodeState(q),
                    consumer: encode(q.consumer),
                  })),
                ),
                Date.now(),
                q.consumer.physicalTarget,
                q.consumer.incarnation,
                releaseDigest,
                routeDigest,
              ],
            );
            return { rows: new Map(rows.rows.map((r) => [r.id, r])), release, cost };
          });
          return members.map((queried, i) => {
            const cost = bookCostShare(result.cost, i, members.length);
            if (!('rows' in result)) return { ...result, cost };
            const row = result.rows.get(queried.snapshot.observation);
            const fallback = { status: 'recover' as const, cost };
            if (!row) return fallback;
            try {
              const covered = { observation: '0:' + row.bootstrap };
              const definition = restoreDefinition(row.read_definition, row, result.release, ports.search);
              if (
                !('bookTypeList' in definition.capture) ||
                !definition.capture.bookTypeList ||
                row.covered !== ports.search.encodeState(covered)
              )
                return fallback;
              const retained = ports.search.decodeState<{ digest: string; data: SourceBindingRetainedDefinition }>(
                row.definition,
              );
              if (retained.digest !== hash(ports.search.encodeState(retained.data)))
                return fail('binding_mismatch', cost);
              requireSameDefinition(definition, retained.data);
              freeze(definition);
              return {
                status: 'joined' as const,
                definition,
                queried,
                covered,
                execution: null,
                cost,
                bookPopulation: bookPopulationKey(
                  row.coverage_publication,
                  row.coverage_generation,
                  row.owner_epoch,
                  row.withdrawal_digest,
                  definition,
                ),
              };
            } catch (error) {
              if (error instanceof BindingError) return fail(error.reason, cost);
              if (error instanceof TypeError || error instanceof RangeError) return fail('binding_mismatch', cost);
              return fallback;
            }
          });
        },
      );
      if (batch) {
        const result = await batch;
        if (result.status !== 'recover') return result;
        const single = await joinNative({ queried: q }, context, 'book-page');
        const cost = publicFilterBindingCost();
        addCost(cost, result.cost);
        addCost(cost, single.cost);
        return { ...single, cost };
      }
    }
    return joinNative({ queried: q }, context, 'book-page');
  });
  nativeBookPreparations.set(bootstrapBinding, beginBookPages);
  if (ports.search.readLiteralDelivery)
    nativeLiteralDeliveries.set(bootstrapBinding, async ({ source, literalDelivery, registration }, context) => {
      if (!ownsSource(source)) return fail('binding_mismatch');
      const joined = await joinNativeCut({ queried: literalDelivery }, context, { literalRegistration: registration });
      if (joined.status !== 'joined') return joined;
      return {
        status: 'adopted',
        bootstrap: joined.cut.bootstrap,
        queried: joined.queried,
        cost: joined.cost,
      };
    });
  nativePreparations.set(bootstrapBinding, async (input, context) => {
    if (!('bootstrap' in input))
      return beginRetained(
        input,
        context,
        undefined,
        input.inputLimit,
        input.usePublishedCoverage ?? false,
        input.definition,
      );
    if (input.coldEnrollment) {
      return run(context, async (cost, db) => {
        const request = structuredClone(input.coldEnrollment!);
        const expected = structuredClone(input.subjectEnrollment);
        const inputLimit = input.inputLimit ?? preparationInputLimit;
        if (
          !expected?.capturingOnly ||
          expected.registration.partition !== 0 ||
          !Number.isSafeInteger(inputLimit) ||
          inputLimit < 0 ||
          inputLimit > preparationInputLimit
        )
          throw new BindingError('binding_mismatch');
        const { row, definition, bootstrap } = await withReadTransaction(
          db,
          (client) => loadBootstrap(input.bootstrap, client),
          context.deadline,
        );
        if (
          row.held_birth != null ||
          row.coverage_generation === null ||
          bootstrap.snapshot !== 'prepared' ||
          !('catalogueCoverage' in definition.capture) ||
          definition.capture.catalogueCoverage !== true ||
          'representation' in definition.capture ||
          !isDeepStrictEqual(definition.source, expected.source) ||
          encode(bootstrap.consumer) !== encode(expected.consumer) ||
          definition.readDefinition !== expected.consumer.readDefinition ||
          definition.meaning.digest !== expected.consumer.meaningDigest
        )
          throw new BindingError('binding_mismatch');

        const keys = [...publicFilterCoverageKeys(definition.dependencyKeys, true)].sort((a, b) =>
          Buffer.compare(Buffer.from(a), Buffer.from(b)),
        );
        const funding = coldEnrollmentFunding(request, keys);
        if (cost.inputKeys + funding.inputs > inputLimit || cost.bytes + funding.bytes > request.byteLimit)
          throw new BindingError('owner_unavailable');

        const baseline = {
          bootstrap: row.bootstrap,
          registration: expected.registration,
          definition: definition.readDefinition,
          consumer: ports.search.encodeConsumer(bootstrap.consumer),
          originalConsumer: bootstrap.consumer,
          sourceConsumer: row.consumer,
          accounts: false,
          generation: row.coverage_generation,
          source: definition.source,
          job: request.job,
          keys,
        };
        const adopt = async (ranges: readonly PreparedEnrollmentRange[], frontier?: number) => {
          const state = await adoptColdEnrollment(db, baseline, ranges, context.deadline, frontier);
          return { status: state === 'adopted' ? ('range-adopted' as const) : ('range-pending' as const), cost };
        };
        if (request.action === 'adopt') return adopt(request.ranges);
        const prepared = await prepareColdEnrollment(db, baseline, request.ranges, async (range) => {
          const grouped = ports.access.newAccountEnrollment;
          const enrollment = {
            bootstrap: row.bootstrap,
            registration: baseline.registration,
            readDefinition: baseline.definition,
            keys,
            keyLimit: Math.max(1, keys.length),
            accounts: false,
          };
          const size = grouped?.groupSize ?? 1;
          for (let start = range.start; start < range.end; start += size) {
            const partitions = Array.from({ length: Math.min(size, range.end - start) }, (_, i) => start + i);
            if (grouped && partitions.length > 1 && (await grouped.enroll(db, { ...enrollment, partitions }, context)))
              continue;
            for (const partition of partitions)
              await ports.access.enrollAccountHome(db, { ...enrollment, partition }, context);
          }
        });
        if (request.action === 'prepare-and-adopt') return adopt(prepared.ranges, prepared.frontier);
        return { status: 'ranges-prepared' as const, ranges: prepared.ranges, cost };
      });
    }
    const retained = await run(context, async (cost, db) => {
      // Finish the original Source read before Search registration or Access enrollment takes a checkout.
      const expected = input.subjectEnrollment;
      const read = async (client: CommandTransaction) => {
        const recovered = input.recovery && pendingCuts.get(input.recovery);
        if (input.recovery) pendingCuts.delete(input.recovery);
        const cut =
          !expected && recovered?.deadline === context.deadline && recovered.cut.bootstrap.id === input.bootstrap
            ? recovered.cut
            : await loadBootstrap(input.bootstrap, client);
        const { row, definition, bootstrap } = cut;
        if (row.state !== 'capturing' && row.state !== 'begun') throw new BindingError('observation_lost');
        if (
          expected &&
          ((expected.capturingOnly && (row.queried !== null || row.publication_job !== null)) ||
            row.coverage_publication !== null ||
            bootstrap.snapshot !== 'prepared' ||
            !('catalogueCoverage' in definition.capture) ||
            definition.capture.catalogueCoverage !== true ||
            'representation' in definition.capture ||
            !isDeepStrictEqual(definition.source, expected.source) ||
            encode(bootstrap.consumer) !== encode(expected.consumer))
        )
          throw new BindingError('binding_mismatch');
        if (!expected?.capturingOnly || row.state === 'capturing') return { status: 'retained' as const, cut, cost };
        if (
          definition.readDefinition !== expected.consumer.readDefinition ||
          definition.meaning.digest !== expected.consumer.meaningDigest
        )
          throw new BindingError('binding_mismatch');
        requirePopulationBaseline(row);
        const { rowCount } = await client.query(
          `/* semantic.native-keyed:5:5 */
           SELECT 1 FROM search.public_filter_registration r
           JOIN search.public_filter_target t USING (partition_no,physical_target)
           JOIN search.public_filter_coverage_preparation c
             ON (c.partition_no,c.registration,c.bootstrap)=(r.partition_no,r.id,$3::uuid)
           WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active'
             AND r.consumer_bootstrap=$4 AND r.consumer_work IS NOT NULL
             AND r.consumer=$5 AND r.physical_target=$6 AND t.incarnation=$7
             AND c.consumer=r.consumer AND c.definition=$8 AND c.generation=$9 AND c.root=$10
             AND c.population_protocol=1 AND c.after_home=4096
             AND NOT EXISTS (SELECT FROM search.public_filter_observation o
               WHERE (o.partition_no,o.registration)=(r.partition_no,r.id) AND o.state<>'closed')
             AND NOT EXISTS (SELECT FROM search.identity_writer_gate g
               WHERE (g.partition_no,g.physical_target)=(r.partition_no,r.physical_target)
                 AND g.publication_fence IS NOT NULL)`,
          [
            expected.registration.partition,
            expected.registration.id,
            row.bootstrap,
            bootstrap.id,
            ports.search.encodeConsumer(expected.consumer),
            expected.consumer.physicalTarget,
            expected.consumer.incarnation,
            definition.readDefinition,
            row.coverage_generation,
            row.coverage_root,
          ],
        );
        if (rowCount !== 1) throw new BindingError('binding_mismatch');
        return { status: 'enrollment-sealed' as const, cost };
      };
      return expected ? await withReadTransaction(db, read, context.deadline) : await read(db);
    });
    if (retained.status !== 'retained') return retained;
    if (retained.cut.row.state === 'begun') {
      if (retained.cut.row.coverage_publication) {
        return run(context, async (cost, db) => {
          addCost(cost, retained.cost);
          await requireServingCoverage(retained.cut, db);
          return { status: 'begun' as const, bootstrap: retained.cut.bootstrap, cost };
        });
      }
      if (!retained.cut.row.coverage_sealed || retained.cut.row.coverage_after !== 4096)
        return fail('owner_unavailable', retained.cost);
      return {
        status: 'begun',
        bootstrap: retained.cut.bootstrap,
        cost: retained.cost,
      };
    }
    const result = await beginRetained(
      {
        source: sourceReader(retained.cut.definition),
        meaning: retained.cut.definition.meaning,
        capture: retained.cut.definition.capture,
        consumer: retained.cut.bootstrap.consumer,
        snapshot: retained.cut.bootstrap.snapshot,
      },
      context,
      input.subjectEnrollment
        ? {
            ...retained.cut,
            enrollmentRegistration: input.subjectEnrollment.registration,
            ...(input.subjectEnrollment.capturingOnly ? { receiptPageOnly: true } : {}),
          }
        : retained.cut,
      (input.inputLimit ?? preparationInputLimit) - retained.cost.inputKeys,
    );
    addCost(retained.cost, result.cost);
    if ('bootstrap' in result && result.bootstrap.id !== input.bootstrap)
      return fail('observation_lost', retained.cost);
    // A previously sealed cut returned above. This turn completed an enrollment batch.
    if (result.status === 'begun') return { ...result, enrollmentAdvanced: true, cost: retained.cost };
    return { ...result, cost: retained.cost };
  });
  nativePublicationCompletions.set(bootstrapBinding, async (request, context, spent) => {
    if (
      spent &&
      (!Number.isSafeInteger(spent.inputKeys) ||
        spent.inputKeys < 0 ||
        spent.inputKeys >= preparationInputLimit ||
        !Number.isSafeInteger(spent.bytes) ||
        spent.bytes < 0 ||
        spent.bytes >= 4 * 1024 * 1024)
    )
      return fail('owner_unavailable');
    const input = structuredClone(request),
      deadline = context.deadline;
    return run({ deadline }, async (cost, db) => {
      // Pin the original operands before any dispatch/adoption uncertainty. Search owns the
      // generation record; Source stores only its locator and its own original binding operands.
      if ('bootstrap' in input) {
        const joined = await joinNative({ queried: input.queried, execution: input.execution }, { deadline }, 'repair');
        addCost(cost, joined.cost);
        if (joined.status !== 'joined') return { ...joined, cost };
        const cut = await loadBootstrap(input.bootstrap, db, joined.definition);
        if (cut.bootstrap.snapshot !== 'prepared' || encode(cut.bootstrap.covered) !== encode(joined.covered))
          throw new BindingError('binding_mismatch');
        cost.frontierWrites++;
        const pinned = await db.query(
          `/* semantic.native-keyed:3:6 */
           UPDATE semantic.public_filter_bootstrap b
           SET publication_job=$2::uuid,publication_observation=$3,publication_execution=$4
           FROM search.generation_publication j,core.partition p
           WHERE (b.partition_no,b.bootstrap)=(0,$1::uuid) AND p.partition_no=0
             AND p.write_state='active' AND p.epoch=b.owner_epoch
             AND b.state IN ('begun','adopted')
             AND (b.queried IS NULL OR b.queried=$3)
             AND (b.publication_job IS NULL OR
               (b.publication_job,b.publication_observation,b.publication_execution)=($2::uuid,$3,$4))
             AND (j.partition_no,j.job)=(0,$2::uuid) AND j.consumer=$5::jsonb
             AND j.physical_target=$6 AND j.native_incarnation=$7
             AND j.source_home=0 AND j.binding->>'readDefinition'=b.read_definition::text
             AND (j.observation IS NULL OR j.observation=$3)
           RETURNING b.bootstrap`,
          [
            nativeId(input.bootstrap),
            input.job,
            input.queried.snapshot.observation,
            input.execution,
            input.queried.consumer,
            input.queried.consumer.physicalTarget,
            input.queried.consumer.incarnation,
          ],
        );
        if (pinned.rowCount !== 1) throw new BindingError('binding_mismatch');
      }
      const retained = (
        await db.query<{
          bootstrap: string;
          observation: string;
          execution: string;
        }>(
          `/* semantic.native-keyed:3:5 */
         SELECT b.bootstrap::text,b.publication_observation AS observation,b.publication_execution AS execution
         FROM semantic.public_filter_bootstrap b
         JOIN core.partition p ON p.partition_no=b.partition_no
         JOIN search.generation_publication j ON (j.partition_no,j.job)=(b.partition_no,b.publication_job)
         WHERE (b.partition_no,b.publication_job)=(0,$1::uuid)
           AND p.write_state='active' AND p.epoch=b.owner_epoch
           AND b.state IN ('begun','adopted') AND b.coverage_sealed
           AND j.source_home=0 AND j.binding->>'readDefinition'=b.read_definition::text
           AND (j.observation IS NULL OR j.observation=b.publication_observation)`,
          [input.job],
        )
      ).rows[0];
      if (!retained) throw new BindingError('observation_lost');
      const bootstrap = '0:' + retained.bootstrap;
      const cut = await loadBootstrap(bootstrap, db);
      // Never use the "latest observation" lookup, even when adoption lost its reply.
      const native = await ports.search.readGenerationPublicationCustody(
        pool,
        cut.bootstrap.consumer,
        0,
        { deadline },
        retained.observation,
      );
      addCost(cost, native.cost);
      if (!('definition' in native)) return { ...native, cost };
      if (!native.queried) throw new BindingError('observation_lost');
      requireSameDefinition(cut.definition, native.definition);
      const publication: NativePublicFilterPublication = {
        job: input.job,
        bootstrap,
        queried: native.queried,
        execution: retained.execution,
      };
      if (cut.row.state !== 'adopted' || cut.row.queried !== publication.queried.snapshot.observation) {
        const adopted = await bootstrapBinding.adopt({ bootstrap, queried: publication.queried }, { deadline });
        addCost(cost, adopted.cost);
        if (adopted.status !== 'adopted')
          return { status: 'pending' as const, publication, reason: adopted.reason, cost };
      }
      if (cut.row.ack_protocol === 1) {
        if (!boundSubjectPublication(cut, publication)) throw new BindingError('binding_mismatch');
        const held = cut.row.subscription_protocol === 1;
        const reserve = held ? 24 : 0;
        const points = Math.min(
          reserve + 160 + 20 * 32,
          preparationInputLimit - cost.inputKeys - (spent?.inputKeys ?? 0),
        );
        // Leave room for this statement, its three arguments and its four scalar results.
        const bytes = Math.min(
          ((held ? 80 : 64) + 24 * 32) * 1024,
          4 * 1024 * 1024 - cost.bytes - (spent?.bytes ?? 0) - 1024,
        );
        if (points >= 180 && bytes >= 88 * 1024) {
          // A lost reply can include the home markers, their clock and one range.
          const homes = Math.min(32, Math.floor((points - 160) / 20), Math.floor((bytes - 64 * 1024) / (24 * 1024)));
          const ranges = held ? Math.floor(points / 64) : 1;
          const writes = Math.max(homes + 2, 2 * ranges);
          cost.frontierWrites += ranges;
          cost.bytes += bytes;
          const prepared = await db.query<{
            points: number;
            proof_bytes: number;
            range_writes: number;
            result_writes: number;
          }>(
            `/* semantic.native-keyed:${points}:${points}:${writes} */
             SELECT * FROM search.${held ? 'prepare_subject_ack_prefix_v1' : 'prepare_public_filter_ack_batch'}($1,$2,$3)`,
            [publication.job, points, bytes],
          );
          const batch = prepared.rows[0]!;
          const unused = points - batch.points;
          cost.inputKeys -= unused;
          cost.rows -= unused;
          cost.dependencyPoints -= unused;
          cost.bytes -= bytes - batch.proof_bytes;
          cost.frontierWrites -= ranges - batch.range_writes;
          cost.resultWrites -= writes - batch.result_writes;
          if (batch.range_writes > 0) {
            return {
              status: 'pending' as const,
              publication,
              reason: 'owner_unavailable' as const,
              advanced: true as const,
              cost,
            };
          }
        }
      }
      // Until the verified chain closes, the exact original execution still
      // needs repair. The terminal settlement always verifies the full seal.
      const terminal = await db.query(
        `/* semantic.native-keyed:1:2 */
         SELECT 1 FROM semantic.public_filter_repair_step
         WHERE (partition_no,bootstrap,execution)=(0,$1,$2)
           AND verified_root IS NOT NULL AND verified_next IS NULL AND complete`,
        [retained.bootstrap, retained.execution],
      );
      if (terminal.rowCount === 0)
        return { status: 'pending' as const, publication, reason: 'owner_unavailable' as const, cost };
      // Prior Search reads consume the same allowance. They fund no additional
      // Source work and must not be charged again in the returned Source cost.
      const settlementSpent = {
        ...cost,
        inputKeys: cost.inputKeys + (spent?.inputKeys ?? 0),
        bytes: cost.bytes + (spent?.bytes ?? 0),
      };
      const settled = await settleNative(publication, { deadline }, settlementSpent);
      addCost(cost, settled.cost);
      if (settled.status !== 'joined')
        return {
          status: 'pending' as const,
          publication,
          reason: settled.reason,
          ...('advanced' in settled && settled.advanced === true ? { advanced: true as const } : {}),
          ...('ackAttempted' in settled ? { ackAttempted: true as const } : {}),
          cost,
        };
      // Clean current population alone cannot replace the independently verified original
      // chain and Search's dispatch/winner/copy/writer/physical-target completion above.
      const observation = await readPublicFilterPopulation(
        db,
        nativeRouting,
        {
          kind: 'population',
          queried: native.queried,
          start: settled.execution!.start,
          execution: retained.execution,
          context: { deadline },
        },
        ports.search,
        ports.access,
        { job: publication.job, bootstrap: retained.bootstrap, terminal: settled.terminal },
      );
      addCost(cost, observation.cost);
      if (
        observation.status !== 'observed' ||
        !observation.routingComplete ||
        observation.unacknowledged.length ||
        observation.blocking.some(({ phase, scope }) => phase === 'pending' || scope === 'unresolved')
      )
        return { status: 'pending' as const, publication, reason: 'owner_unavailable' as const, cost };
      return {
        status: 'complete' as const,
        publication,
        definition: settled.definition,
        covered: settled.covered,
        execution: settled.execution!,
        observation,
        terminal: settled.terminal,
        settlement: settled.settlement,
        cost,
      };
    });
  });
  return Object.freeze(bootstrapBinding);
}
