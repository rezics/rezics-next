import type { Pool, PoolClient } from 'pg';
import type { AssetCloseStage } from './public-filter-custody-contract.ts';
import type { BookShelfFacet } from './book-keyword-pruning.ts';
import type { AccessClient } from '../request/access.ts';
import type { BookRankCopyCuts, BookRankStableSeal } from '../semantic/contract/book-rank.ts';
import { encode } from './public-filter-codec.ts';
import type { DiscoveryConsumerQuery, DiscoveryEngineHit } from './discovery.ts';
import type { SearchHit } from './query.ts';
import type { BookKeywordIdentityClose, ReleaseActivation, SubjectSnapshot } from './source.ts';
import type { SourceBindingFailureReason } from '../semantic/index.ts';
import type { StockBookPageFinal } from './stock-book-rank-window.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerCapture,
  PublicFilterConsumerContext,
  PublicFilterConsumerOperations,
  PublicFilterConsumerQuery,
  PublicFilterConsumerRefill,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';

export type TitleWorkCandidates = (ids: readonly string[]) => Promise<readonly (SearchHit | DiscoveryEngineHit)[]>;

/** Fixed labels from the original capture. No consumer, key, observation or source payload is retained. */
export type PublicFilterCaptureWitness =
  | Readonly<{
      stage:
        | 'definition'
        | 'registration'
        | 'population-bootstrap'
        | 'retained-population-bootstrap'
        | 'published-coverage'
        | 'begin'
        | 'population-repair';
      reason?: SourceBindingFailureReason;
    }>
  | Readonly<{
      stage: 'open-registration-observation';
      reason: 'observation_has_consumer_work' | 'observation_without_consumer_work';
    }>;

export type BookPageDisclosureCheck = (
  client: AccessClient,
  confirmOriginalAnchors?: (terms: ReadonlyMap<number, SubjectSnapshot>, originals: readonly string[]) => void,
  /** Present only when the native owner has checked this activation on the same transaction. */
  activation?: ReleaseActivation,
  identityClose?: BookKeywordIdentityClose,
) => Promise<void>;
/** Prepare read-only inputs independently of the physical check. The result runs on native FINAL. */
export type BookPagePresentationClose = (() => Promise<BookPageDisclosureCheck>) & {
  /** Reassemble the same members after the candidate's FINAL was rolled back. */
  recover?: () => Promise<void>;
};
export class BookCardPresentationStale extends Error {}
export type BookPageDisposition = 'close-exhausted' | 'keep-cursor';
export type BookRankWait = (delayMs: number) => Promise<void>;

/** Request-local milestones only. Never persist these as a grant or a coverage receipt. */
export type BookRankEvent =
  | 'claim_pending'
  | 'claim_unavailable'
  | 'claim_granted'
  | 'claim_retry_pending'
  | 'claim_retry_unavailable'
  | 'claim_retry_granted'
  | 'pit_opened'
  | 'retention_started'
  | 'retention_unproved'
  | 'retained_strict'
  | 'retained_scoped'
  | 'retained_history'
  | 'seal_strict_unavailable'
  | 'seal_moved'
  | 'delta_strict_missing'
  | 'delta_scoped_missing'
  | 'delta_overflow'
  | 'delta_unproven'
  | 'delta_changed'
  | 'delta_disjoint'
  | 'delta_stable'
  | 'source_final_pending'
  | 'opening_window_missing'
  | 'opening_parent_missing'
  | 'opening_originals_unavailable'
  | 'opening_ready'
  | 'disclosure_window_unproved'
  | 'disclosure_parent_unproved'
  | 'disclosure_keyword_changed'
  | 'disclosure_ready';
export type ObserveBookRank = (event: BookRankEvent) => void;

/** Request-local access to the SAME native consumer. This object is never serialized
 * or accepted as permission: every transition resolves the original native rows.
 */
export type PublicFilterCoveragePage = Readonly<{
  capture(plan: PublicCanonicalCaptureInput, snapshot: 'pit' | 'prepared'): Promise<PublicFilterConsumerCapture>;
  /** This mounted caller has selected an original first window and will query it on this page. */
  captureBookFirstWindow?(
    plan: PublicCanonicalCaptureInput,
    waitForRank?: BookRankWait,
    members?: readonly import('./stock-book-rank-window.ts').StockBookRankMember[],
    sealStockRank?: () => Promise<readonly import('./stock-book-rank-window.ts').StockBookRankMember[]>,
  ): Promise<PublicFilterConsumerCapture>;
  captureWitness?(): PublicFilterCaptureWitness | undefined;
  /** One keyed nomination per window on its original observation. Does not consume the ranked stream. */
  titleWorkCandidates?: TitleWorkCandidates;
  /** Reload unpublished ranked originals exactly once under the new page use. */
  resumePageCandidates?: TitleWorkCandidates;
  query(
    queried: PublicFilterQueriedObservation,
    refill?: PublicFilterConsumerRefill,
  ): Promise<PublicFilterConsumerQuery>;
  queryDiscovery(
    queried: PublicFilterQueriedObservation,
    refill?: PublicFilterConsumerRefill,
    shelf?: BookShelfFacet,
  ): Promise<DiscoveryConsumerQuery>;
  /** Private mounted Book selection. Finish or refill must settle this first window before publication. */
  queryBookFirstWindow?(queried: PublicFilterQueriedObservation): Promise<DiscoveryConsumerQuery>;
  /** Keep the complete first execution under its native expiry owner for independent continuation. */
  retainStockRank?(
    execution: string,
    consumed: number,
  ): import('./discovery-service.ts').BookRankWindowCursor | undefined;
  /** Persist each prefix before refill. The final window can seal its exact prefix in the same revision. */
  consume(execution: string, consumed: number, finalWindow?: boolean): Promise<void>;
  /** After all dependent reads, metadata and cursor construction, including empty exhaustion. */
  finish(
    checkBookDisclosure?: BookPageDisclosureCheck,
    bookDisposition?: BookPageDisposition,
    prepareBookPresentation?: BookPagePresentationClose,
    bookGroup?: StockBookPageFinal,
    pendingPage?: import('./subject-page-progress.ts').SubjectPageSettlement,
  ): Promise<void>;
  /** Abandons admission; it cannot stand in for finish or certify an uncertain child. */
  dispose(): Promise<void>;
  /** Whether the outer request must still close the exact observation after disposal. */
  mayCloseObservationOnFailure?(): boolean;
  /** Release this finished page's reference while closing its exhausted observation.
   * A lazy page exposes the operation only after opening its native page. */
  closeExhausted?: ((observe?: (stage: AssetCloseStage) => void) => Promise<void>) | undefined;
  /** True only for the page's own freshly attached asset PIT after successful FINAL. */
  ownsAssetPit?(queried: PublicFilterQueriedObservation): boolean;
  /** Translate native refusal without treating an unknown serving error as authority. */
  failure(error: unknown): PublicFilterConsumerUnavailable;
}>;

type Opener = (
  context: PublicFilterConsumerContext,
  capture?: Extract<PublicFilterConsumerCapture, { status: 'captured' }>,
  observeRank?: ObserveBookRank,
) => PublicFilterCoveragePage;
const openers = new WeakMap<PublicFilterConsumerOperations, Opener>();
type HomeCustodyHandoff = (capture: Extract<PublicFilterConsumerCapture, { status: 'captured' }>) => boolean;
const homeHandoffs = new WeakMap<PublicFilterConsumerOperations, HomeCustodyHandoff>();
const starts = new WeakMap<PublicFilterConsumerContext, string>();

/** Installed only by the real consumer factory, including its resource-owner wrapper. */
export function installPublicFilterCoveragePage(operations: PublicFilterConsumerOperations, open: Opener): void {
  if (openers.has(operations)) throw new TypeError('Coverage page factory already installed');
  openers.set(operations, open);
}

export function forwardPublicFilterCoveragePage(
  original: PublicFilterConsumerOperations,
  wrapper: PublicFilterConsumerOperations,
): void {
  const open = openers.get(original);
  if (open) installPublicFilterCoveragePage(wrapper, open);
  const handoff = homeHandoffs.get(original);
  if (handoff) homeHandoffs.set(wrapper, handoff);
}

/** The worker can release local custody only of an actual independent native capture.
 * Its durable serving PIT claim continues to own recovery and retirement. */
export function installHomeCustodyHandoff(operations: PublicFilterConsumerOperations, handoff: HomeCustodyHandoff) {
  homeHandoffs.set(operations, handoff);
}

export function handHomeCustodyToPublisher(
  operations: PublicFilterConsumerOperations,
  capture: Extract<PublicFilterConsumerCapture, { status: 'captured' }>,
) {
  return homeHandoffs.get(operations)?.(capture) === true;
}

export function openPublicFilterCoveragePage(
  operations: PublicFilterConsumerOperations,
  context: PublicFilterConsumerContext,
  capture?: Extract<PublicFilterConsumerCapture, { status: 'captured' }>,
  observeRank?: ObserveBookRank,
): PublicFilterCoveragePage {
  const open = openers.get(operations);
  if (!open) throw new TypeError('Native coverage page factory is unavailable');
  // Only the native factory can recognize its actual capture result. A copied or
  // deserialized result cannot carry a meter, change a cut or transfer ownership.
  return open(Object.freeze({ deadline: context.deadline }), capture, observeRank);
}

/** Each ID names an already planned native page. The Source statement resolves
 * every original binding and deadline before it retains a start for that page.
 */
export async function withPublicFilterCoverageStarts<T>(
  pages: readonly Readonly<{ context: PublicFilterConsumerContext; id: string }>[],
  run: () => Promise<T>,
): Promise<T> {
  const installed: PublicFilterConsumerContext[] = [];
  try {
    for (const { context, id } of pages) {
      if (starts.has(context)) throw new TypeError('Concurrent native coverage starts');
      starts.set(context, id);
      installed.push(context);
    }
    return await run();
  } finally {
    for (const context of installed) starts.delete(context);
  }
}

export function withPublicFilterCoverageStart<T>(
  context: PublicFilterConsumerContext,
  id: string,
  run: () => Promise<T>,
): Promise<T> {
  return withPublicFilterCoverageStarts([{ context, id }], run);
}

export function publicFilterCoverageStart(context: PublicFilterConsumerContext): string | null {
  return starts.get(context) ?? null;
}

const rankFinalCuts = new WeakMap<
  PublicFilterConsumerContext,
  {
    queried: string;
    execution: string;
    cuts: BookRankCopyCuts;
  }
>();

/** Search installs the verdict only for the original observation and sealed execution. */
export async function withBookRankFinalCuts<T>(
  context: PublicFilterConsumerContext,
  queried: PublicFilterQueriedObservation,
  execution: string,
  cuts: BookRankCopyCuts,
  run: () => Promise<T>,
): Promise<T> {
  if (rankFinalCuts.has(context) || roleClients.get(context)?.stableRank)
    throw new TypeError('Concurrent Book rank final roles');
  rankFinalCuts.set(context, { queried: encode(queried), execution, cuts });
  try {
    return await run();
  } finally {
    rankFinalCuts.delete(context);
  }
}

export function bookRankFinalCuts(
  context: PublicFilterConsumerContext,
  queried: PublicFilterQueriedObservation,
  execution: string,
): BookRankCopyCuts | undefined {
  const proof = rankFinalCuts.get(context);
  return proof?.execution === execution && proof.queried === encode(queried) ? proof.cuts : undefined;
}

const roleClients = new WeakMap<
  PublicFilterConsumerContext,
  {
    pool: Pool;
    client: PoolClient;
    isolation: 'READ COMMITTED' | 'REPEATABLE READ';
    genericPlans?: true;
    stableRank?: { queried: string; execution: string; seal: BookRankStableSeal };
  }
>();

/** Carry the native stable seal directly into FINAL on the same role lease. */
export async function withBookRankStableSeal<T>(
  context: PublicFilterConsumerContext,
  pool: Pool,
  client: PoolClient,
  queried: PublicFilterQueriedObservation,
  execution: string,
  seal: BookRankStableSeal,
  run: () => Promise<T>,
): Promise<T> {
  const role = roleClients.get(context);
  if (
    role?.pool !== pool ||
    role.client !== client ||
    role.isolation !== 'REPEATABLE READ' ||
    role.stableRank ||
    rankFinalCuts.has(context) ||
    queried.snapshot.kind !== 'pit'
  )
    throw new TypeError('Invalid Book rank seal lease');
  role.stableRank = { queried: encode(queried), execution, seal };
  try {
    return await run();
  } finally {
    delete role.stableRank;
  }
}

export function bookRankStableSeal(
  context: PublicFilterConsumerContext,
  pool: Pool,
  client: PoolClient,
  queried: PublicFilterQueriedObservation,
  execution: string,
): BookRankStableSeal | undefined {
  const role = roleClients.get(context);
  if (role?.pool !== pool || role.client !== client || role.isolation !== 'REPEATABLE READ') return;
  const proof = role.stableRank;
  if (proof?.execution === execution && proof.queried === encode(queried)) return proof.seal;
}

/** Only the exact native Source role may join its page's bounded transaction. */
export async function withPublicFilterRoleClient<T>(
  context: PublicFilterConsumerContext,
  pool: Pool,
  client: PoolClient,
  run: () => Promise<T>,
  isolation: 'READ COMMITTED' | 'REPEATABLE READ' = 'READ COMMITTED',
  genericPlans = false,
): Promise<T> {
  if (roleClients.has(context)) throw new TypeError('Concurrent native coverage roles');
  roleClients.set(context, { pool, client, isolation, ...(genericPlans && { genericPlans: true }) });
  try {
    return await run();
  } finally {
    roleClients.delete(context);
  }
}

export function publicFilterRoleClient(
  context: PublicFilterConsumerContext,
  pool: Pool,
  isolation?: 'READ COMMITTED' | 'REPEATABLE READ',
): PoolClient | undefined {
  const lease = roleClients.get(context);
  return lease?.pool === pool && (isolation === undefined || lease.isolation === isolation) ? lease.client : undefined;
}

export function publicFilterRoleGenericPlans(context: PublicFilterConsumerContext, pool: Pool, client: PoolClient) {
  const role = roleClients.get(context);
  return role?.pool === pool && role.client === client && role.genericPlans === true;
}
