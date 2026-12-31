import { isInteractivePresentation, type InteractivePresentation } from '@rezics/operations/interactive-post';
import {
  canReadInteractivePilot,
  prepareThreadReadDecisions,
  type ThreadReadDecisions,
} from './interactive-audience.ts';
import type { DiscussionActivity } from './discussion-activity-schema.ts';
import { ContentNotFoundError } from './read-errors.ts';
import { reviewTagIds } from '@rezics/composition';
import { citationFields, revisionCitations, type StoredReviewCitations } from './review-citations.ts';
import { memoizedValue } from '../memoized.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readVisibleRatingQuestion } from '../rating/index.ts';
import { ratingQuestionView } from '../rating/question-view.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { createHash } from 'node:crypto';
import {
  bindRealmSubjectReadWork,
  realmSubjectBegin,
  realmSubjectCommit,
  realmSubjectPartition,
  realmSubjectContentPoint,
  realmSubjectReadRoot,
  type RealmSubjectReadContext,
} from './realm-subject-disclosure-work.ts';
import { parseStoredDocument, recentCanonicalDocument, serializeDocument } from '@rezics/document';
import { realmRulesDocumentByteLimit } from '@rezics/document/realm-rules';
import { isSpdxLicense } from './document.ts';
import presentationRuleBodies from './community-presentation-rules.sql';
import {
  rulesKey,
  type CommunityPresentation,
  type PresentedRules,
  type RulesReference,
} from './community-presentation-model.ts';
import {
  none,
  prepareCommunityPresentationRound,
  unavailable,
  unknownMembers,
  type CommunityPresentationDependencies,
} from './community-presentation-source.ts';
import { readRealmPresentationImages } from './realm-media.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';
import {
  commandAccessContext,
  accountStandingCheck,
  accessClock,
  interactivePostNoticeAdmission,
  interactivePostNoticeStanding,
  createResourcePublicEligibility,
  readAccount,
  readNativeAccessTime,
  withDeadlineClientOrigin,
  withDiscussionReadPreparation,
  withDiscussionReadSnapshot,
} from './access-port.ts';
import { authoritativeTimeValue, releaseOperationalTime } from '../command/command.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm-read.ts';
import { createReadEligibilityWork } from './read-eligibility-access-work.ts';
import type { AuthoritativeTime, CommandAttempt } from '../command/command.ts';
import type { AccessContext } from '../request/access.ts';
import { measurePostHistoryPhase as measureHistory } from '../request/post-history-phase.ts';
import { prepareSiblingPosts, withPostListing } from './post-preparation.ts';
import type { ContentEditionSource } from './edition-model.ts';
import { prepareEditionSubject, type EditionSourceAuthorization } from './edition-subject.ts';
import type {
  RevisionDisclosureReaderGate,
  RevisionDisclosureRow,
  RevisionDisclosureSource,
  RevisionDisclosureTarget,
} from './revision-disclosure-model.ts';
import { revisionDisclosureSourceCurrent } from './revision-disclosure-source.ts';
import type { ProtectedWorkSourceGuard } from './protected-work-release-source.ts';
import { observationOf, revisionDisclosureRow } from './revision-disclosure-store.ts';
import { DurableInitiatorUnavailableError } from '../access/contract/index.ts';
import type { DurableOperationAnchor, InitiatorRestorer } from '../access/content-adapter.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { CommandUnavailableError } from '../command/command.ts';
import { hasQueryAccounting, withConnection } from '../database/pool.ts';
import { withReadConnection } from './read-connection.ts';
import { readPartition, readPartitions, type Partition } from '../partition/partition.ts';
import { readContentAnchors } from './partition-anchors.ts';
import { accessExplicitCheck, accessCheck } from './access-port.ts';
import type {
  Access,
  AccessCheck,
  AccessClient,
  Actor,
  ReadDecisions,
  Resource as AccessResource,
} from '../request/access.ts';
import { prepareReadDecisions } from './access-port.ts';
import { contentPostBenefitForPost, type ContentPostBenefit } from '../access/content-benefit.ts';
import { withPostListingBuyerPlan } from '../access/post-listing-plan.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { isBoardPinRevision } from './core/index.ts';
import { isErasedPlaceholder } from './model.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import currentBan from '../community/ban-current.sql';
import type {
  Anchored,
  AnchoredPosition,
  BoardId,
  BoardRecord as BoardView,
  ErasedPlaceholder,
  ItemView as StoredItemView,
  Page,
  PostId,
  ReadContext,
  RevisionId,
  RevisionView as StoredRevisionView,
  ReviewVoteCitation,
  ThreadId,
  ThreadView as StoredThreadView,
  Visibility,
} from './model.ts';
import { REACTION_KINDS } from './events.ts';
import { pagePostCandidates } from './post-pages.ts';
import { pageRevisionCandidates } from './revision-pages.ts';
import {
  readNativePostRevisionPage,
  type HistoryPostObservation,
  type NativePostRevisionPage,
} from './history-page.ts';
import { resourceKey, type Resource } from '@rezics/operations/resource';
import type { ReactionFamily } from './reaction-resource.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { RESOURCE_PAGE_LIMIT } from '../resource/reader.ts';
import postThreads from './resource-post-threads.sql';
import read from './read-chain.sql';
import pageCounts from './reaction-count-page.sql';
import viewerReactions from './reaction-viewer.sql';
import pageSubjectReactionCounts from './subject-reaction-count-page.sql';
import readBoardBatch from './read-board-batch.sql';
import readChainBatch from './read-chain-batch.sql';
import readPostBatch from './read-post-batch.sql';
import discussionHeads from './read-discussion-heads.sql';
import readRevisionBatch from './read-revision-batch.sql';
import readRealmBatch from './read-realm-batch.sql';
import banCurrentManyBatch from './ban-current-many-batch.sql';
import matchThreadTextBatch from './match-thread-text-batch.sql';

function reactionKinds(): ReadonlySet<string> {
  return memoizedValue(reactionKinds, () => new Set(REACTION_KINDS));
}
/** The receipt revision for the command response currently being disclosed. */
const replayedRevision = new AsyncLocalStorage<string>();
export type RealmDisclosureScope = {
  realmId?: string | null;
  realmResource?: AccessResource;
  realmEvidence?: unknown;
  realmEvidencePrepared?: boolean;
  associationCheck?: Promise<boolean>;
  accessCheck?: Promise<boolean>;
};
const realmDisclosure = new AsyncLocalStorage<RealmDisclosureScope>();
const threadReadAdmission = new AsyncLocalStorage<() => Promise<void>>();
const publishedPageLimit = 21;
type ReadingPagePlan = {
  context?: ReadContext;
  documents: Map<string, AvailablePayload['body']>;
};
const readingPagePlans = new AsyncLocalStorage<ReadingPagePlan | undefined>();

/** The prepared statements belong to the connection. Document references belong to one request. */
export async function withReadingPagePlans<T>(pool: Pool, run: () => Promise<T>): Promise<T> {
  const plan: ReadingPagePlan | undefined = hasQueryAccounting(pool) ? undefined : { documents: new Map() };
  try {
    return await readingPagePlans.run(plan, plan ? () => withDiscussionReadPreparation(run) : run);
  } finally {
    plan?.documents.clear();
  }
}

/** Server-owned work between initial and final disclosure, without changing the published reader port. */
export function withThreadReadAdmission<T>(beforeFinal: () => Promise<void>, read: () => Promise<T>): Promise<T> {
  return threadReadAdmission.run(beforeFinal, read);
}

/** Share one containing-Realm proof across the thread and post checks in a disclosure. */
export function currentRealmDisclosureScope(): RealmDisclosureScope | undefined {
  return realmDisclosure.getStore();
}

function withRealmDisclosureScope<T>(read: () => Promise<T>): Promise<T> {
  if (realmDisclosure.getStore()) return read();
  return realmDisclosure.run({}, read);
}

/** One exact command replay. GET reads stay outside this scope, so owner roles
 * and the public floor still cannot authorize erased metadata. */
export function withReplayedRevision<T>(revisionId: string, read: () => Promise<T>): Promise<T> {
  return replayedRevision.run(revisionId, read);
}
export type ViewerReactionKind = (typeof REACTION_KINDS)[number];

/** Erased slots retain identity without disclosing bytes or a digest of erased text. */
type AvailablePayload = Readonly<{
  presentation?: InteractivePresentation;
  translations?: import('./post-languages.ts').PostLanguages;
  translation?: import('./post-languages.ts').PostTranslation;
  availability: 'available';
  body: NonNullable<StoredItemView['body']>;
  sha256: string;
}>;
type ErasedPayload = Readonly<{
  availability: 'erased';
  removed: true;
  body: null;
  sha256: null;
  restorableUntil?: string;
}>;
type ContentPayload = AvailablePayload | ErasedPayload;
type WithheldPayload = Readonly<{
  availability: 'withheld';
  removed: true;
  body: null;
  sha256: null;
  decisionId?: string;
}>;
type ItemFields = Omit<StoredItemView, 'availability' | 'body' | 'sha256'>;
export type ItemView = ItemFields & ContentPayload;
export type WithheldPostEntry = ItemFields & WithheldPayload;
export type RevisionView = Omit<StoredRevisionView, 'availability' | 'body' | 'sha256'> & ContentPayload;
export type PostEntry = ItemView | (ErasedPlaceholder & { readonly restorableUntil?: string }) | WithheldPostEntry;
export type ThreadView = Omit<StoredThreadView, 'firstPost'> &
  Readonly<{ firstPost: PostEntry; activity?: DiscussionActivity }>;

/** Timing seam for composed tests. It runs after a read's initial Board and Access checks and before its final
 * disclosure; it never changes what the read returns. Production leaves it absent. */
export type DisclosureBarrier = (target: Readonly<{ threadId: string; postId?: string }>) => Promise<void>;
/** Timing-only observation after page enrichment, with all source connections released. */
export type PageDisclosureBarrier = (target: Readonly<{ boardId: string; threadId?: string }>) => Promise<void>;
export type ContentReadDependencies = Readonly<{
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  clock: () => Date;
  disclosureBarrier?: DisclosureBarrier;
  pageDisclosureBarrier?: PageDisclosureBarrier;
  /** Real wall time for realm read deadlines; absent callers keep the composition clock. */
  deadlineNow?: () => number;
}>;
/** Retain the initial source and prepared native authority across foreign work.
 * The optional qualifier evaluates already-prepared native checks in the same
 * source snapshot; it must not prepare authority or open a foreign checkout.
 */
export type RetainContentRead<T> = (
  current: (qualify?: (client: AccessClient) => Promise<void>) => Promise<Anchored<T | null>>,
) => void;
/** A chapter consumes one exact body and closes the same Post observation
 * after checking its canonical bytes. The close never selects another body. */
type ExactBodyRead = Readonly<{
  expectedSha256: string;
  close: RetainContentRead<NativePostMetadata>;
}>;

export type NativeDraftMetadata = Readonly<{
  id: string;
  threadId: string;
  firstPostId: string;
  revisionId: string;
  authorId: string;
  kind: 'discussion' | 'review';
  documentKind: 'opening' | 'reply';
  title: string | null;
  savedAt: string;
  licence: string;
  subjectIds: readonly string[];
  mediaIds: readonly string[];
  board: { id: string; title: string | null; realmId: string | null };
}>;
/** Exact Post identity under ordinary current disclosure, with no revision body selected.
 * The full Thread title and its compact label share the retained opening observation.
 * Replies inherit neither. This is internal metadata. */
export type NativePostMetadata = Readonly<{
  interactivePilot?: true;
  id: string;
  threadId: string;
  revisionId: string;
  authorId: string;
  publishedByDelegate?: true;
  createdAt: string;
  isReply: boolean;
  licence: string;
  sha256: string;
  visibility: Visibility;
  kind: 'discussion' | 'review';
  documentKind: 'opening' | 'reply';
  title: string | null;
  fullTitle: string | null;
  subjectIds: readonly string[];
}>;
export type NativeThreadSearchMetadata = Readonly<{
  title: string | null;
  kind: ThreadView['kind'];
  authorId: string;
  boardId: string;
  openingId: string;
  openingAuthorId: string;
  openingRevisionId: string | null;
}>;
type NativeDisclosed = PostEntry | ThreadView | NativeDraftMetadata | NativePostMetadata | NativeThreadSearchMetadata;
export type { Actor, ReadContext, ReviewVoteCitation };

type Kind = 'board' | 'thread' | 'post' | 'revision';
type Row = {
  kind: Kind;
  id: string;
  thread_id: string | null;
  board_id: string | null;
  parent_id: string | null;
  author_id: string | null;
  author_erased?: boolean;
  published_by_delegate?: boolean;
  interactive_pilot?: boolean;
  interactive_presentation?: unknown;
  head_id: string | null;
  first_post_id: string | null;
  thread_kind: 'discussion' | 'review' | null;
  board_purpose: 'discussion' | 'reviews' | null;
  answer_mode?: string;
  answer_revision?: number;
  pin_revision?: (typeof readBoardBatch)['~reylo']['element']['pin_revision'];
  vote_citation: StoredReviewCitations;
  translations?: AvailablePayload['translations'] | null;
  translation_body?: Buffer | null;
  review_tag_ids?: string[] | null;
  platform_review_tag_ids?: string[] | null;
  title: string | null;
  visibility: Visibility;
  security_revision: string;
  availability: 'available' | 'erased';
  created_at: Date;
  revised_at: Date | null;
  licence: string;
  subject_ids: string[];
  media_ids: string[];
  body: Buffer | null;
  sha256: Buffer | null;
  realm_id: string | null;
  publication_place_id?: string | null;
  question?: boolean | null;
  video_comment?: boolean | null;
  discussion_subject_id?: string | null;
  published_at?: string | null;
  restore_until: Date | null;
  restorable: boolean;
  decision_id: string | null;
  revision_restriction: 'public' | 'hard' | null;
  revision_restriction_decision_id: string | null;
  matches?: boolean | null;
};
type Chain = { thread: Row; posts: Row[]; revision: Row | null };
type Key = { at: string; id: string };

// Server-only observations: never add ancestry or raw candidate keys to a public DTO.
const reviewSelections = new WeakMap<PostEntry, { author: string[]; automatic: string[] }>();
export function ownReviewSelection(post: PostEntry) {
  return reviewSelections.get(post);
}
const openingTags = new WeakMap<ThreadView, ReadonlySet<string>>();
export function publishedReviewTags(thread: ThreadView) {
  return openingTags.get(thread);
}
const contentSourceWitnesses = new WeakMap<object, string>();
type ThreadPostSelectionWitness = Readonly<{ interval: string; fullOpening: boolean }>;
const threadPostSelectionWitnesses = new WeakMap<object, ThreadPostSelectionWitness>();

export function contentSourceWitness(value: PostEntry | ThreadView): string | undefined {
  return contentSourceWitnesses.get(value);
}

export function threadPostSelectionWitness(page: Page<PostEntry>): ThreadPostSelectionWitness | undefined {
  return threadPostSelectionWitnesses.get(page);
}

export class InvalidThreadPostCursorError extends TypeError {
  constructor() {
    super('Invalid content cursor');
  }
}

export { ContentNotFoundError } from './read-errors.ts';

function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new TypeError('Invalid content identity');
  return value;
}

/** All pool preparation happens outside this boundary. Uncertain native reads
 * discard their connection instead of queueing cleanup behind expired I/O. */
export async function snapshot<T>(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  id: string,
  context: Pick<RealmSubjectReadContext, 'deadline' | 'work'>,
  work: (client: AccessClient) => Promise<T>,
): Promise<Anchored<T>> {
  return withReadConnection(dependencies.pool, context.deadline, async ({ client, uncertain, discard, retain }) => {
    bindRealmSubjectReadWork(client, context.work);
    let beginAttempted = false;
    try {
      await realmSubjectBegin(client, () => {
        beginAttempted = true;
      });
      const partitionNo = partitionOf(route(id));
      const partition = context.work
        ? await realmSubjectPartition(client, partitionNo)
        : await readPartition(client, partitionNo);
      if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
      if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
      // Each mounted unmetered observation still owns its own read-only repeatable-read snapshot.
      const value =
        readingPagePlans.getStore() && !context.work
          ? await withDiscussionReadSnapshot(client, () => work(client))
          : await work(client);
      await realmSubjectCommit(client);
      beginAttempted = false;
      return { value, anchor: { partition, epoch: partition.epoch, position: partition.position } };
    } catch (error) {
      retain(error);
      if (beginAttempted) {
        if (uncertain) discard(error);
        else {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackError) {
            discard(rollbackError);
          }
        }
      }
      throw error;
    }
  });
}

type BatchKey = { route: number; id: string; thread_id: string };
type RealmBatchRow = {
  title: string;
  address: string | null;
  route: number;
  realm_id: string;
  state: string;
  visibility: 'public' | 'protected';
  head_revision_id: string;
  created_at: Date;
  revision_created_at: Date;
};
type BanKey = { route: number; realm_id: string; account_ids: string[] };

type BoardDisclosureFinal = Readonly<{ boardAnchor: AnchoredPosition; parentAllowed: boolean }>;
type BoardDisclosureHint = Readonly<{
  boardId: BoardId;
  board: BoardView;
  decisions?: ThreadReadDecisions;
  query?: string;
  expectedRevisions?: ReadonlyMap<string, string>;
  onFinal?: (final: BoardDisclosureFinal) => void;
}>;
const boardDisclosureHint = new AsyncLocalStorage<BoardDisclosureHint>();

export function withBoardDisclosure<T>(
  boardId: BoardId,
  board: BoardView,
  work: () => Promise<T>,
  decisions?: ThreadReadDecisions,
  options: Pick<BoardDisclosureHint, 'query' | 'expectedRevisions' | 'onFinal'> = {},
): Promise<T> {
  return boardDisclosureHint.run(
    {
      boardId,
      board: { ...board },
      ...(decisions ? { decisions } : {}),
      ...options,
      ...(options.expectedRevisions ? { expectedRevisions: new Map(options.expectedRevisions) } : {}),
    },
    work,
  );
}

function batchKey(id: string, threadId = id): BatchKey {
  return { route: route(id), id, thread_id: threadId };
}

async function batchRows(
  client: AccessClient,
  kind: Kind,
  keys: readonly BatchKey[],
  includeBody = false,
  query = '',
): Promise<Row[]> {
  if (keys.length === 0) return [];
  const statement = {
    board: readBoardBatch,
    thread: readChainBatch,
    post: readPostBatch,
    revision: readRevisionBatch,
  }[kind];
  const parameters = {
    keys: JSON.stringify(keys),
    include_body: includeBody,
    query,
  };
  const values = statement.params.map((name) => parameters[name as keyof typeof parameters]);
  const result =
    readingPagePlans.getStore() && !realmSubjectReadRoot(client)
      ? await client.query<Row>({ name: `content_reading_${kind}_batch_v2`, text: statement.sql, values })
      : await client.query<Row>(statement.sql, values);
  return result.rows;
}

async function visibleThreadRows(
  client: AccessClient,
  decisions: ThreadReadDecisions,
  actor: Actor,
  keys: readonly BatchKey[],
) {
  const threads = await batchRows(client, 'thread', keys);
  if (!threads.some((thread) => thread.interactive_pilot) || (await decisions.allowsPilot(client, actor)))
    return threads;
  return threads.filter((thread) => !thread.interactive_pilot);
}

async function batchRealms(client: AccessClient, ids: readonly string[]): Promise<RealmBatchRow[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const parameters = { keys: JSON.stringify(unique.map((id) => ({ route: route(id), id }))) };
  const result = await client.query<RealmBatchRow>(
    readRealmBatch.sql,
    readRealmBatch.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  return result.rows;
}

function requiredBanKeys(actor: Actor, boards: readonly Row[]): BanKey[] {
  if (actor.kind !== 'account') return [];
  const accountIds = new Set([
    actor.accountId,
    ...(actor.requestedBy?.split(':')[3] ? [actor.requestedBy.split(':')[3]!] : []),
  ]);
  const realmIds = new Set<string>();
  for (const board of boards) {
    if (board.realm_id && board.visibility !== 'published') realmIds.add(board.realm_id);
  }
  return [...realmIds].map((realmId) => ({
    route: route(realmId),
    realm_id: realmId,
    account_ids: [...accountIds],
  }));
}

function actorBanAccounts(actor: Actor): readonly string[] {
  if (actor.kind !== 'account') return [];
  const principal = actor.requestedBy?.split(':')[3];
  return [...new Set([actor.accountId, ...(principal ? [principal] : [])])];
}

function createBanEvidence(
  client: AccessClient,
  actor: Actor,
  boards: readonly Row[],
  realms: readonly RealmBatchRow[] = [],
): { read(at: string): Promise<ReadonlySet<string>>; current(): Promise<ReadonlySet<string>> } {
  const keys = requiredBanKeys(actor, boards);
  const known = new Set(keys.map((key) => key.realm_id));
  const accounts = actorBanAccounts(actor);
  for (const realm of realms) {
    if (accounts.length && realm.visibility === 'protected' && !known.has(realm.realm_id))
      keys.push({ route: realm.route, realm_id: realm.realm_id, account_ids: [...accounts] });
  }
  let evidence: Promise<ReadonlySet<string>> | undefined;
  let evidenceAt: string | undefined;
  return {
    async read(at) {
      if (!keys.length) return new Set();
      if (!evidence || evidenceAt !== at) {
        evidenceAt = at;
        const parameters = { keys: JSON.stringify(keys), at };
        evidence = client
          .query<{ route: number; realm_id: string; account_id: string }>(
            banCurrentManyBatch.sql,
            banCurrentManyBatch.params.map((name) => parameters[name as keyof typeof parameters]),
          )
          .then((result) => new Set(result.rows.map((row) => `${row.realm_id}/${row.account_id}`)));
      }
      return evidence;
    },
    async current() {
      return evidence ?? new Set();
    },
  };
}

function decisionAllowed(
  row: Row,
  decision: Readonly<{ allowed: boolean; explicit: boolean }> | undefined,
  actor: Actor,
  tombstone: boolean,
): boolean {
  return !!decision?.allowed && admissible(row, actor, tombstone);
}

/** Every content partition is in this pool's database. One tuple probe reads
 * the anchors, and all following key batches use complete routed identities. */
async function batchSnapshot<T>(
  dependencies: Pick<ContentReadDependencies, 'pool'>,
  ids: readonly string[],
  context: Pick<ReadContext, 'deadline'>,
  work: (client: AccessClient, anchors: ReadonlyMap<number, Partition>) => Promise<T>,
  snapshotClient?: AccessClient,
): Promise<{ value: T; anchors: ReadonlyMap<number, Partition> }> {
  const partitionNos = [...new Set(ids.map((id) => partitionOf(route(id))))];
  async function readBound(client: AccessClient) {
    const anchors = await readContentAnchors(client, partitionNos);
    return { value: await work(client, anchors), anchors };
  }
  if (snapshotClient) return readBound(snapshotClient);
  return withReadConnection(dependencies.pool, context.deadline, async ({ client, uncertain, discard, retain }) => {
    let beginAttempted = false;
    try {
      beginAttempted = true;
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const result = await readBound(client);
      await client.query('COMMIT');
      beginAttempted = false;
      return result;
    } catch (error) {
      retain(error);
      if (beginAttempted) {
        if (uncertain) discard(error);
        else {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackError) {
            discard(rollbackError);
          }
        }
      }
      throw error;
    }
  });
}

/** Locate exact Posts by their native routes. A parent alone never discloses a Post. */
export async function readPostThreadIds(
  dependencies: Pick<ContentReadDependencies, 'pool'>,
  ids: readonly string[],
  deadline: number,
): Promise<ReadonlyMap<string, string>> {
  if (ids.length > RESOURCE_PAGE_LIMIT) throw new RangeError('Too many Post locators');
  if (!ids.length) return new Map();
  const { value } = await batchSnapshot(dependencies, ids, { deadline }, async (client) => {
    const rows = await nativeSourceQuery(client, postThreads, { ids: [...ids], routes: ids.map(route) });
    const parents = new Map<string, string>();
    for (const { id, threadId } of rows) {
      if (id && threadId && routeOf(id) === routeOf(threadId)) parents.set(id, threadId);
    }
    return parents;
  });
  return value;
}

export async function prepareBoardPageDecisions(
  dependencies: ContentReadDependencies,
  context: ReadContext,
  includeReportInspection = false,
  time?: AuthoritativeTime,
): Promise<ThreadReadDecisions> {
  const actions = ['thread:read', 'post:read', 'board:read'];
  if (includeReportInspection) actions.push('moderation:read_reports');
  const input = {
    actor: context.actor,
    context: { pool: dependencies.pool, deadline: context.deadline },
    ...(time === undefined ? {} : { time }),
  };
  try {
    // Realm ownership is discovered inside the candidate snapshot, so prepare
    // the one superset before it whenever the installed catalogue has realm:read.
    return await prepareThreadReadDecisions(dependencies.access, {
      ...input,
      actions: new Set([...actions, 'realm:read']),
    });
  } catch (error) {
    // A non-Realm board does not need realm:read. Some direct test/embedded
    // Access catalogues intentionally omit it, and the port rejects that
    // unconfigured action before doing any preparation I/O.
    if (!(error instanceof RangeError) || error.message !== 'Invalid read decision actions') throw error;
    return prepareThreadReadDecisions(dependencies.access, {
      ...input,
      actions: new Set(actions),
    });
  }
}

function readChainRows(client: AccessClient, values: unknown[]) {
  return readingPagePlans.getStore() && !realmSubjectReadRoot(client)
    ? client.query<Row>({ name: 'content_reading_chain_v2', text: read.sql, values })
    : client.query<Row>(read.sql, values);
}

async function point(
  client: AccessClient,
  kind: Kind,
  id: string,
  threadId = id,
  bytes = false,
  nativeEligibility = false,
  translated = false,
): Promise<Row | null> {
  const parameters = {
    route: route(id),
    id,
    kind: translated ? 'translated_revision' : kind,
    thread_id: threadId,
    include_body: bytes,
  };
  const values = read.params.map((name) => parameters[name as keyof typeof parameters]);
  const dispatch = () => readChainRows(client, values);
  // Access's native eligibility producer already accounts its own verification.
  const { rows } =
    nativeEligibility || !realmSubjectReadRoot(client)
      ? await dispatch()
      : await realmSubjectContentPoint(client, kind, values, dispatch);
  return rows.length === 1 ? rows[0]! : null;
}

/** The terminal null parent must be observed. A cycle, foreign thread, missing
 * row or 33rd reply ancestor is absence, never a truncated visible chain. */
async function chain(
  client: AccessClient,
  threadId: string,
  postId?: string,
  revisionId?: string,
  opening = false,
): Promise<Chain | null> {
  let thread: Row | null;
  const posts: Row[] = [];
  let id = postId;
  if ((opening || id) && !realmSubjectReadRoot(client)) {
    const home = route(threadId);
    if (id && route(id) !== home) return null;
    const parameters = {
      route: home,
      id: opening ? threadId : id!,
      kind: opening ? 'opening' : 'thread_post',
      thread_id: threadId,
      include_body: false,
    };
    const { rows } = await readChainRows(
      client,
      read.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    thread = rows.find((row) => row.kind === 'thread' && row.id === threadId) ?? null;
    const selected = rows.find((row) => row.kind === 'post');
    if (
      rows.length !== 2 ||
      !thread ||
      !selected ||
      !selected.head_id ||
      selected.thread_id !== threadId ||
      selected.id !== (opening ? thread.first_post_id : id) ||
      route(selected.id) !== home
    )
      return null;
    posts.push(selected);
    id = selected.parent_id ?? undefined;
  } else {
    thread = await point(client, 'thread', threadId);
    if (!thread) return null;
    if (opening) {
      if (!thread.first_post_id) return null;
      id = thread.first_post_id;
    }
  }
  const seen = new Set(posts.map((post) => post.id));
  while (id) {
    if (route(id) !== route(threadId) || seen.has(id) || posts.length >= 33) return null;
    seen.add(id);
    const post = await point(client, 'post', id, threadId);
    if (!post || !post.head_id) return null;
    posts.push(post);
    id = post.parent_id ?? undefined;
  }
  const selected = posts[0];
  const revision = selected ? await point(client, 'revision', revisionId ?? selected.head_id!, threadId) : null;
  if (selected && (!revision || revision.parent_id !== selected.id)) return null;
  return { thread, posts, revision };
}

const signature = (row: Row) =>
  JSON.stringify([
    row.kind,
    row.id,
    row.thread_id,
    row.board_id,
    row.publication_place_id,
    row.parent_id,
    row.author_id,
    row.head_id,
    row.first_post_id,
    row.thread_kind,
    row.interactive_pilot ?? false,
    row.interactive_presentation ?? null,
    row.board_purpose,
    row.title,
    row.visibility,
    row.security_revision,
    row.availability,
    row.realm_id,
    row.restore_until,
    row.restorable,
    row.decision_id,
    row.revision_restriction,
    row.revision_restriction_decision_id,
  ]);
const fingerprint = (value: Chain | null) =>
  value &&
  JSON.stringify([signature(value.thread), ...value.posts.map(signature), value.revision && signature(value.revision)]);

/** Call only after fresh authorization of every row in the reopened chain.
 * Keep the decoded document alone. Metadata and viewer state always come from the current read. */
function readingDocument(context: ReadContext, chain: Chain, epoch: number, witness: string) {
  const plan = readingPagePlans.getStore();
  const revision = chain.revision;
  if (
    !plan ||
    plan.context !== context ||
    chain.thread.thread_kind !== 'discussion' ||
    chain.thread.visibility !== 'published' ||
    chain.thread.availability !== 'available' ||
    revision?.sha256?.byteLength !== 32 ||
    revision.availability !== 'available' ||
    revision.revision_restriction !== null ||
    revision.vote_citation ||
    chain.posts.some(
      (post) =>
        post.visibility !== 'published' || post.availability !== 'available' || post.revision_restriction !== null,
    )
  )
    return;
  const digest = revision.sha256.toString('hex');
  const key = `${epoch}/${digest}/${witness}`;
  return { documents: plan.documents, key, digest, body: plan.documents.get(key) };
}

/** Only a whole-Post hold on a previously published Post can supply a
 * public placeholder. Both native row queries enforce the same condition. */
function isCommittedWithheldReference(row: Row): boolean {
  return row.kind === 'post' && row.visibility === 'taken_down' && row.decision_id !== null;
}

function bookGateIsValid(gate: RevisionDisclosureReaderGate): boolean {
  const { membership, observation } = gate;
  if (
    observation.state !== 'issued' ||
    observation.catalogue.catalogueId !== membership.catalogueId ||
    observation.target.revisionId !== membership.sourceRevisionId
  )
    return false;
  return true;
}

function bookGateMatchesRow(gate: RevisionDisclosureReaderGate, row: Row): boolean {
  if (!bookGateIsValid(gate)) return false;
  const { observation } = gate;
  return (
    (row.kind === 'thread' && row.id === observation.target.threadId) ||
    (row.kind === 'post' && row.id === observation.target.postId && row.thread_id === observation.target.threadId)
  );
}

type ProtectedWorkOpening = Readonly<{
  kind: 'protected-work';
  actor: Extract<Actor, { kind: 'account' }>;
  source: ProtectedWorkSourceGuard;
}>;

type ScopedOpening = RevisionDisclosureReaderGate | ProtectedWorkOpening;

function protectedWorkMatches(gate: ProtectedWorkOpening, row: Row, actor: Actor): boolean {
  if (actor !== gate.actor || row.visibility !== 'draft') return false;
  const { target } = gate.source;
  return (
    (row.kind === 'thread' && row.id === target.threadId) ||
    (row.kind === 'post' && row.id === target.postId && row.thread_id === target.threadId)
  );
}

function sameDisclosureTarget(left: RevisionDisclosureTarget, right: RevisionDisclosureTarget): boolean {
  return (
    left.threadId === right.threadId &&
    left.postId === right.postId &&
    left.revisionId === right.revisionId &&
    left.sha256 === right.sha256
  );
}

async function currentBookDisclosure(
  gate: RevisionDisclosureReaderGate,
  readDisclosure: () => Promise<RevisionDisclosureRow | null>,
  readCurrentSource: (source: RevisionDisclosureSource) => Promise<boolean>,
): Promise<boolean> {
  const original = gate.observation;
  if (!bookGateIsValid(gate)) return false;
  const row = await readDisclosure();
  if (!row) return false;
  const current = observationOf(row);
  if (
    current.state !== 'issued' ||
    current.catalogue.catalogueId !== original.catalogue.catalogueId ||
    !sameDisclosureTarget(current.target, original.target) ||
    current.issuerAccountId !== original.issuerAccountId ||
    current.licence !== original.licence ||
    current.incarnation.postTransactionId !== original.incarnation.postTransactionId ||
    current.incarnation.threadTransactionId !== original.incarnation.threadTransactionId ||
    current.incarnation.postSecurityRevision !== original.incarnation.postSecurityRevision ||
    current.incarnation.threadSecurityRevision !== original.incarnation.threadSecurityRevision
  )
    return false;
  return readCurrentSource({
    ...current.target,
    licence: current.licence,
    creatorAccountId: current.issuerAccountId,
    incarnation: current.incarnation,
  });
}

function admissible(
  row: Row,
  actor: Actor,
  tombstone: boolean,
  opening?: ScopedOpening,
  exactRestriction: 'public' | 'hard' | null = null,
): boolean {
  if (exactRestriction === 'hard') return false;
  if (
    row.visibility === 'draft' &&
    (actor.kind !== 'account' || row.author_id !== actor.accountId) &&
    !(opening && ('kind' in opening ? protectedWorkMatches(opening, row, actor) : bookGateMatchesRow(opening, row)))
  )
    return false;
  if (row.visibility === 'taken_down' || row.availability === 'erased') return tombstone;
  return ['published', 'protected', 'draft'].includes(row.visibility);
}

type ErasedReadProof = { explicit: boolean };

// A fresh published discussion pass owns this evidence. Map original row
// objects to their exact reopened counterparts, never to a permission result.
const currentDiscussionRows = new WeakMap<
  object,
  {
    actor: Actor;
    owns: (client: AccessClient) => boolean;
    rows: ReadonlyMap<Row, Row>;
  } & ({ kind: 'ordinary' } | { kind: 'buyer'; time: AuthoritativeTime })
>();

// Ordinary membership checks consume only metadata from the very same
// transaction. Access still owns the live time, principal, Realm and grants.
async function withOrdinaryRows(
  client: AccessClient,
  actor: Actor,
  evidence: object,
  original: Row,
  reopened: Row,
  decide: () => Promise<boolean>,
): Promise<boolean> {
  return withDeadlineClientOrigin(client, async (owns) => {
    const rows = new Map([[original, reopened]]);
    currentDiscussionRows.set(evidence, { kind: 'ordinary', actor, owns, rows });
    try {
      return await decide();
    } finally {
      currentDiscussionRows.delete(evidence);
    }
  });
}

/** @internal Shared post-read resources: every domain operand uses the evaluator's principal. */
export function readResource(
  row: Row,
  evidence: object,
  tombstone = false,
  placeholder = false,
  withheldReference = false,
  opening?: ScopedOpening,
  revisionPubliclyWithheld = false,
  postBenefit?: ContentPostBenefit,
): AccessResource {
  const action = `${row.kind}:read`;
  const resource = { route: route(row.id), id: row.id };
  const privateWork = opening && 'kind' in opening ? opening : undefined;
  const bookGate = opening && !('kind' in opening) ? opening : undefined;
  const native = createReadEligibilityWork(row, resource.route, evidence, bookGate);
  const resourceWithEligibility = {
    ...resource,
    ...(postBenefit ? { authenticatedBenefit: postBenefit } : {}),
    eligibility: createResourcePublicEligibility({
      resource,
      action,
      work: native.work,
      async prepare(context) {
        return native.prepare(context);
      },
      async verify(context) {
        const { client, actor, at } = context;
        const pass =
          (row.kind === 'post' || row.kind === 'thread') && !context.work && context.evidence === evidence
            ? currentDiscussionRows.get(evidence)
            : undefined;
        const observed =
          pass &&
          pass.actor === actor &&
          pass.owns(client) &&
          (pass.kind === 'ordinary' ? !postBenefit && !opening : row.kind === 'post' && pass.time === context.time)
            ? pass.rows.get(row)
            : undefined;
        const current =
          observed ??
          (await native.point(context, () => point(client, row.kind, row.id, row.thread_id ?? row.id, false, true)));
        if (
          !current ||
          current.title !== row.title ||
          signature(current) !== signature(row) ||
          !admissible(current, actor, tombstone, opening)
        )
          throw new ContentNotFoundError();
        if (
          current.kind === 'board' &&
          current.realm_id &&
          current.visibility !== 'published' &&
          actor.kind === 'account'
        ) {
          // Assignment references are authenticated before disclosure. Check both
          // fixed identities, independently of the grant's subject or membership.
          const principal = actor.requestedBy?.split(':')[3];
          const accounts = new Set([actor.accountId, ...(principal ? [principal] : [])]);
          for (const accountId of accounts) {
            const parameters = { route: route(current.id), realm_id: current.realm_id, account_id: accountId, at };
            const values = currentBan.params.map((name) => parameters[name as keyof typeof parameters]);
            const bans = await native.ban(context, values, () =>
              client.query<{ banned: boolean }>(currentBan.sql, values),
            );
            if (bans.rows.length !== 0) throw new ContentNotFoundError();
          }
        }
        // Erased public slots still require the requested scope from account tokens.
        if (placeholder && actor.kind === 'account' && !actor.scopes.includes(action))
          return native.complete(context, false);
        const bookEligible =
          (current.visibility === 'draft' || revisionPubliclyWithheld) &&
          bookGate !== undefined &&
          bookGateMatchesRow(bookGate, current) &&
          (await currentBookDisclosure(
            bookGate,
            () => native.disclosure(context, () => revisionDisclosureRow(client, bookGate.observation.disclosureId)),
            (source) => native.source(context, () => revisionDisclosureSourceCurrent(client, source)),
          ));
        return native.complete(
          context,
          ((current.visibility === 'published' && !revisionPubliclyWithheld) ||
            bookEligible ||
            (privateWork !== undefined && protectedWorkMatches(privateWork, current, actor)) ||
            (withheldReference && !revisionPubliclyWithheld && isCommittedWithheldReference(current))) &&
            ((!tombstone && current.availability === 'available') || placeholder),
        );
      },
    }),
  };
  return resourceWithEligibility;
}

/** The shared formula alone supplies floor, grant, scope, account and denial operands. */
async function prepare(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  row: Row,
  context: RealmSubjectReadContext,
  evidence: object,
  tombstone = false,
  placeholder = false,
  erasedProof?: ErasedReadProof,
  withheldReference = false,
  sharedContext?: AccessContext,
  opening?: ScopedOpening,
  revisionPubliclyWithheld = false,
  postBenefit?: ContentPostBenefit,
): Promise<AccessCheck> {
  const action = `${row.kind}:read`;
  const resourceWithEligibility = readResource(
    row,
    evidence,
    tombstone,
    placeholder,
    withheldReference,
    opening,
    revisionPubliclyWithheld,
    postBenefit,
  );
  const accessContext = sharedContext ?? {
    pool: dependencies.pool,
    deadline: context.deadline,
    ...(context.work ? { work: context.work } : {}),
  };
  if (erasedProof) {
    const check = await measureHistory('access_prepare', () =>
      accessExplicitCheck(dependencies.access, context.actor, action, resourceWithEligibility, accessContext),
    );
    return async (client, time) => {
      const decision = await check(client, time);
      erasedProof.explicit = decision.explicit;
      return decision.allowed;
    };
  }
  const check = await measureHistory('access_prepare', () =>
    accessCheck(dependencies.access, context.actor, action, resourceWithEligibility, accessContext),
  );
  if (context.work && !check.work) context.work.unavailable(`Content ${action} native work producer`);
  return check;
}

async function observeBoard(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  boardId: BoardId,
  context: ReadContext,
  time?: AuthoritativeTime,
  accessContext?: AccessContext,
): Promise<{ result: Anchored<BoardView | null>; recheck: () => Promise<boolean> }> {
  const observed = await snapshot(dependencies, boardId, context, (client) => point(client, 'board', boardId));
  const row = observed.value;
  const prepareCheck = () =>
    row ? prepare(dependencies, row, context, observed, false, false, undefined, false, accessContext) : null;
  const checked = async (client: AccessClient, check: AccessCheck | null): Promise<Row | null> => {
    const current = await point(client, 'board', boardId);
    if (
      !row ||
      !current ||
      signature(row) !== signature(current) ||
      !admissible(current, context.actor, false) ||
      !check
    )
      return null;
    try {
      return (await measureHistory('access_check', () => check(client, time))) ? current : null;
    } catch (error) {
      // A hard board denial conceals this candidate, including in filtered lists.
      if (error instanceof ContentNotFoundError) return null;
      throw error;
    }
  };
  const check = await prepareCheck();
  const result = await snapshot(dependencies, boardId, context, async (client): Promise<BoardView | null> => {
    const current = await checked(client, check);
    if (!current) return null;
    return {
      id: current.id,
      realmId: current.realm_id ?? null,
      route: route(boardId),
      title: current.title,
      purpose: current.board_purpose!,
      visibility: current.visibility,
      securityRevision: current.security_revision,
      availability: current.availability,
      createdAt: current.created_at.toISOString(),
    };
  });
  return {
    result,
    // Prepare fresh permission evidence against the original Board observation.
    // The earlier proof can expire while other owners finish their reads.
    recheck: async () => {
      const finalCheck = await prepareCheck();
      const final = await snapshot(
        dependencies,
        boardId,
        context,
        async (client) => !!(await checked(client, finalCheck)),
      );
      return final.anchor.epoch === observed.anchor.epoch && final.value;
    },
  };
}

function publicationRealm(thread: Row): string | null | undefined {
  const place = thread.publication_place_id;
  return !place || routeOf(place) === null ? undefined : place === GLOBAL_CONTEXT ? null : place;
}

async function observeThreadPublication(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  thread: Row,
  context: RealmSubjectReadContext,
) {
  const realmId = publicationRealm(thread);
  if (realmId === undefined || (thread.interactive_pilot && !(await canReadInteractivePilot(dependencies, context))))
    return null;
  const observeRealm = async () => {
    if (!realmId) return null;
    const realm = { route: route(realmId), id: realmId };
    const check = await accessCheck(
      dependencies.access,
      context.actor,
      'realm:read',
      { ...realm, eligibility: realmReadEligibility(realm) },
      { pool: dependencies.pool, deadline: context.deadline, ...(context.work ? { work: context.work } : {}) },
    );
    return snapshot(dependencies, realmId, context, (client) => allowRealmRead(check, client));
  };
  const realm = await observeRealm();
  if (realm && !realm.value) return null;
  return {
    realmId,
    anchors: realm ? [realm.anchor] : [],
    async recheck() {
      const currentRealm = await observeRealm();
      return (
        (!realm || (currentRealm?.value === true && currentRealm.anchor.epoch === realm.anchor.epoch)) &&
        (!thread.interactive_pilot || (await canReadInteractivePilot(dependencies, context)))
      );
    },
  };
}

/** One batch per row kind, one snapshot per round. Source failures fail the
 * container read; optional producer failures carry no cached positive value. */
export async function readCommunityPresentations(
  deps: CommunityPresentationDependencies,
  realmIds: readonly string[],
  context: ReadContext,
  { includeJoin = true } = {},
): Promise<ReadonlyMap<string, CommunityPresentation>> {
  const ids = [...new Set(realmIds)];
  if (ids.length > 100 || ids.some((id) => routeOf(id) === null)) throw new RangeError('At most 100 routed Realms');
  if (!ids.length) return new Map();
  const decisions = await prepareReadDecisions(deps.access, {
    actor: context.actor,
    actions: new Set(includeJoin ? ['realm:read', 'realm:join'] : ['realm:read']),
    context: { pool: deps.pool, deadline: context.deadline },
  });
  const round = prepareCommunityPresentationRound(deps, ids, context, includeJoin, decisions);
  const initial = await round();
  const refs = [...initial.values()].flatMap((r) =>
    r.reference ? [{ ...r.reference, realmId: r.value.realmId }] : [],
  );
  let rules: Awaited<ReturnType<typeof readExactPublishedRules>> | null = null;
  try {
    rules = await readExactPublishedRules(deps, refs, context);
  } catch {
    /* Optional native dependency is unavailable. */
  }
  const images = new Map<string, Awaited<ReturnType<typeof readRealmPresentationImages>>>();
  // Source snapshots are released. Each unique Realm contributes at most two
  // exact media keys to the native reader, shared by every board in this page.
  for (const [realmId, prepared] of initial) {
    const { avatarMediaId, bannerMediaId } = prepared.presentation;
    if (avatarMediaId === null && bannerMediaId === null) continue;
    images.set(realmId, await readRealmPresentationImages(deps, { realmId, avatarMediaId, bannerMediaId }, context));
  }
  const final = await round();
  const output = new Map<string, CommunityPresentation>();
  for (const [id, current] of final) {
    const prepared = initial.get(id);
    if (prepared?.signature !== current.signature) continue;
    // A changed or lost native count is withheld under this fixed protocol.
    // Never refill or label a prepared cached value current after a transition.
    const before = prepared.value.members;
    const after = current.value.members;
    const members =
      before.state === 'current' &&
      after.state === 'current' &&
      before.version === after.version &&
      before.count === after.count
        ? after
        : unknownMembers;
    const rule = current.reference && rules?.get(rulesKey(current.reference, current.value.realmId));
    output.set(id, {
      ...current.value,
      ...images.get(id),
      members,
      rules: !current.reference
        ? none
        : rules === null
          ? unavailable
          : rule
            ? { state: 'available', value: rule }
            : none,
    });
  }
  return output;
}

export async function readBoard(
  dependencies: ContentReadDependencies,
  boardId: BoardId,
  context: ReadContext,
): Promise<Anchored<import('./model.ts').BoardView | null>> {
  const observed = await observeBoard(dependencies, boardId, context);
  const board = observed.result.value;
  if (!board) return { ...observed.result, value: null };
  if (board.realmId === null) return { ...observed.result, value: { ...board, community: null } };
  const presentation = (await readCommunityPresentations(dependencies, [board.realmId], context)).get(board.realmId);
  if (!presentation || !(await observed.recheck())) return { ...observed.result, value: null };
  return { ...observed.result, value: { ...board, community: presentation } };
}

function boardView(row: Row): BoardView {
  return {
    id: row.id,
    realmId: row.realm_id,
    route: route(row.id),
    title: row.title!,
    purpose: row.board_purpose!,
    visibility: row.visibility,
    securityRevision: row.security_revision,
    availability: row.availability,
    createdAt: row.created_at.toISOString(),
  };
}

function boardRowFromView(board: BoardView): Row {
  return {
    kind: 'board',
    id: board.id,
    thread_id: null,
    board_id: null,
    parent_id: null,
    author_id: null,
    head_id: null,
    first_post_id: null,
    thread_kind: null,
    board_purpose: board.purpose,
    vote_citation: null,
    title: board.title,
    visibility: board.visibility,
    security_revision: board.securityRevision,
    availability: board.availability,
    created_at: new Date(board.createdAt),
    revised_at: null,
    licence: '',
    subject_ids: [],
    media_ids: [],
    body: null,
    sha256: null,
    realm_id: board.realmId,
    restore_until: null,
    restorable: false,
    decision_id: null,
    revision_restriction: null,
    revision_restriction_decision_id: null,
  };
}

function liveRealm(row: RealmBatchRow | undefined, at: string): boolean {
  return (
    row?.state === 'active' &&
    new Date(row.created_at).getTime() <= Date.parse(at) &&
    new Date(row.revision_created_at).getTime() <= Date.parse(at)
  );
}

async function decideBoardAndRealms(
  client: AccessClient,
  decisions: ReadDecisions,
  actor: Actor,
  boards: readonly Row[],
  realms: readonly RealmBatchRow[],
): Promise<
  Readonly<{ boards: ReadonlyMap<string, boolean>; realms: ReadonlyMap<string, boolean>; bans: ReadonlySet<string> }>
> {
  const bans = createBanEvidence(client, actor, boards, realms);
  const boardIds = boards.map((row) => row.id);
  const boardRows = new Map(boards.map((row) => [row.id, row]));
  let boardDecisions: Readonly<Record<string, { allowed: boolean; explicit: boolean }>> = Object.create(null);
  if (boardIds.length) {
    boardDecisions = await decisions.decide(client, {
      action: 'board:read',
      resourceType: 'content.board',
      ids: boardIds,
      eligibility: async (_client, ids, at) => {
        await bans.read(at);
        return Object.fromEntries(ids.map((id) => [id, boardRows.get(id)?.visibility === 'published']));
      },
    });
  }
  const realmIds = realms.map((row) => row.realm_id);
  const realmRows = new Map(realms.map((row) => [row.realm_id, row]));
  const liveRealms = new Set<string>();
  let realmDecisions: Readonly<Record<string, { allowed: boolean; explicit: boolean }>> = Object.create(null);
  if (realmIds.length) {
    realmDecisions = await decisions.decide(client, {
      action: 'realm:read',
      resourceType: 'community.realm',
      ids: realmIds,
      eligibility: async (_client, ids, at) => {
        await bans.read(at);
        return Object.fromEntries(
          ids.map((id) => {
            const realm = realmRows.get(id);
            if (liveRealm(realm, at)) liveRealms.add(id);
            return [id, liveRealms.has(id) && realm?.visibility === 'public'];
          }),
        );
      },
    });
  }
  const banned = await bans.current();
  const accounts = actorBanAccounts(actor);
  const bannedFor = (realmId: string | null) =>
    !!realmId && accounts.some((accountId) => banned.has(`${realmId}/${accountId}`));
  const boardAllowed = new Map(
    boards.map((row) => [
      row.id,
      admissible(row, actor, false) && boardDecisions[row.id]?.allowed === true && !bannedFor(row.realm_id),
    ]),
  );
  const realmAllowed = new Map(
    realms.map((row) => [
      row.realm_id,
      liveRealms.has(row.realm_id) &&
        realmDecisions[row.realm_id]?.allowed === true &&
        (row.visibility === 'public' || !bannedFor(row.realm_id)),
    ]),
  );
  return { boards: boardAllowed, realms: realmAllowed, bans: banned };
}

async function readThreadPublicationBatch(
  client: AccessClient,
  decisions: ReadDecisions,
  actor: Actor,
  threads: readonly Row[],
  anchors: ReadonlyMap<number, Partition>,
) {
  const places = [...new Set(threads.flatMap((thread) => publicationRealm(thread) ?? []))];
  const extra = [...new Set(places.map((id) => partitionOf(route(id))))].filter((partition) => !anchors.has(partition));
  const extraPartitions = extra.length ? [...(await readContentAnchors(client, extra)).values()] : [];
  const realms = await batchRealms(client, places);
  const checked = await decideBoardAndRealms(client, decisions, actor, [], realms);
  const permits = (thread: Row) => {
    const realmId = publicationRealm(thread);
    return realmId !== undefined && (realmId === null || checked.realms.get(realmId) === true);
  };
  return { permits, realms, extraPartitions };
}

export async function readBoardPageCandidateSnapshot<T>(
  dependencies: ContentReadDependencies,
  boardId: BoardId,
  context: ReadContext,
  decisions: ReadDecisions,
  candidatePage: (
    client: AccessClient,
    partition: Partition,
    pinRevision: string,
    answers: { mode: string; revision: number },
  ) => Promise<T>,
  snapshotClient?: AccessClient,
): Promise<Readonly<{ board: BoardView; anchor: Anchored<BoardView>; candidate: T }> | null> {
  const observed = await batchSnapshot(
    dependencies,
    [boardId],
    context,
    async (client, anchors) => {
      const partition = anchors.get(partitionOf(route(boardId)))!;
      const boards = await batchRows(client, 'board', [batchKey(boardId)]);
      const row = boards[0];
      // Bind pins and the candidate range to this snapshot's policy revision.
      if (!row || !isBoardPinRevision(row.pin_revision) || BigInt(row.pin_revision) > 9_223_372_036_854_775_807n)
        return null;
      const realms = row.realm_id ? await batchRealms(client, [row.realm_id]) : [];
      // Candidate identities are inert. Read the range before evaluating the two
      // parent decisions, then discard it when either parent is hidden.
      if (row.answer_mode === undefined || row.answer_revision === undefined)
        throw new ProblemError('dependency_unavailable');
      const candidate = await candidatePage(client, partition, row.pin_revision, {
        mode: row.answer_mode,
        revision: row.answer_revision,
      });
      const checked = await decideBoardAndRealms(client, decisions, context.actor, [row], realms);
      const realmAllowed = !row.realm_id || checked.realms.get(row.realm_id) === true;
      if (!checked.boards.get(row.id) || !realmAllowed) return null;
      return { row, realm: realms[0] ?? null, candidate };
    },
    snapshotClient,
  );
  if (!observed.value) return null;
  const partition = observed.anchors.get(partitionOf(route(boardId)))!;
  const anchor = { partition, epoch: partition.epoch, position: partition.position };
  const view = boardView(observed.value.row);
  return { board: view, anchor: { value: view, anchor }, candidate: observed.value.candidate };
}

function contentFloor(
  row: Row,
  tombstone: boolean,
  placeholder: boolean,
  withheldReference = false,
  exactRestriction: 'public' | 'hard' | null = null,
): boolean {
  return (
    ((row.visibility === 'published' && exactRestriction === null) ||
      (withheldReference && exactRestriction === null && isCommittedWithheldReference(row))) &&
    ((!tombstone && row.availability === 'available') || placeholder)
  );
}

type SelectionRound = Readonly<{
  survivors: readonly string[];
  revisions: ReadonlyMap<string, string>;
  anchors: readonly AnchoredPosition[];
}>;

export async function selectBoardThreadCandidates(
  dependencies: ContentReadDependencies,
  boardId: BoardId,
  threadIds: readonly string[],
  context: ReadContext,
  decisions: ThreadReadDecisions,
  query = '',
  questionsOnly?: 'yes',
): Promise<SelectionRound> {
  if (!threadIds.length) return { survivors: [], revisions: new Map(), anchors: [] };
  const selected = await batchSnapshot(dependencies, threadIds, context, async (client) => {
    const candidates = await visibleThreadRows(
      client,
      decisions,
      context.actor,
      threadIds.map((id) => batchKey(id)),
    );
    const threads =
      questionsOnly === 'yes'
        ? candidates.filter((row) => row.question === true && row.availability === 'available')
        : candidates;
    const threadById = new Map(threads.map((row) => [row.id, row]));
    const posts = await batchRows(
      client,
      'post',
      threads.filter((row) => row.first_post_id).map((row) => batchKey(row.first_post_id!, row.id)),
    );
    const postByThread = new Map(posts.map((row) => [row.thread_id!, row]));
    const revisions = await batchRows(
      client,
      'revision',
      posts.filter((row) => row.head_id).map((row) => batchKey(row.head_id!, row.thread_id!)),
      false,
      query,
    );
    const revisionByPost = new Map(revisions.map((row) => [row.parent_id!, row]));
    const tombstones = new Map<string, boolean>();
    const placeholders = new Map<string, boolean>();
    const withheld = new Map<string, boolean>();
    for (const threadId of threadIds) {
      const post = postByThread.get(threadId);
      const revision = post ? revisionByPost.get(post.id) : undefined;
      const erased = !!post && (post.availability === 'erased' || revision?.availability === 'erased');
      const isWithheld = !!post && !erased && isCommittedWithheldReference(post);
      tombstones.set(threadId, erased);
      if (post) {
        tombstones.set(post.id, erased || isWithheld || post.availability === 'erased');
        placeholders.set(post.id, post.availability === 'erased' || isWithheld);
        withheld.set(post.id, isWithheld);
      }
    }
    const threadEligible = new Map(
      threads.map((row) => [row.id, contentFloor(row, tombstones.get(row.id) ?? false, false)]),
    );
    const postEligible = new Map(
      posts.map((row) => [
        row.id,
        contentFloor(
          row,
          tombstones.get(row.id) ?? false,
          placeholders.get(row.id) ?? false,
          withheld.get(row.id) ?? false,
          revisionByPost.get(row.id)?.revision_restriction ?? null,
        ),
      ]),
    );
    const threadAccess = threads.length
      ? await decisions.decide(client, {
          action: 'thread:read',
          resourceType: 'content.thread',
          ids: threads.map((row) => row.id),
          eligibility: async (_client, ids) =>
            Object.fromEntries(ids.map((id) => [id, threadEligible.get(id) === true])),
        })
      : {};
    const postAccess = posts.length
      ? await decisions.decide(client, {
          action: 'post:read',
          resourceType: 'content.post',
          ids: posts.map((row) => row.id),
          eligibility: async (_client, ids) => Object.fromEntries(ids.map((id) => [id, postEligible.get(id) === true])),
        })
      : {};
    const survivors: string[] = [];
    const expected = new Map<string, string>();
    for (const id of threadIds) {
      const thread = threadById.get(id);
      const post = postByThread.get(id);
      const revision = post ? revisionByPost.get(post.id) : undefined;
      if (
        !thread ||
        !post ||
        !revision ||
        thread.board_id !== boardId ||
        (questionsOnly === 'yes' && tombstones.get(post.id)) ||
        !decisionAllowed(thread, threadAccess[id], context.actor, tombstones.get(id) ?? false) ||
        !decisionAllowed(post, postAccess[post.id], context.actor, tombstones.get(post.id) ?? false) ||
        revision.revision_restriction === 'hard'
      )
        continue;
      if (
        query &&
        (post.availability !== 'available' || revision.availability !== 'available' || revision.matches !== true)
      )
        continue;
      survivors.push(id);
      expected.set(id, revision.id);
    }
    return { survivors, revisions: expected };
  });
  const anchors = [...selected.anchors.values()].map((partition) => ({
    partition,
    epoch: partition.epoch,
    position: partition.position,
  }));
  return { ...selected.value, anchors };
}

export async function discloseBoardPageThreads(
  dependencies: ContentReadDependencies,
  boardId: BoardId,
  inputBaseline: BoardView,
  inputThreadIds: readonly string[],
  inputExpectedRevisions: ReadonlyMap<string, string>,
  inputContext: ReadContext,
  decisions: ThreadReadDecisions,
  query = '',
  inputSubjectScope?: { subjectId: string; placeId: string },
  snapshotClient?: AccessClient,
): Promise<
  Readonly<{
    items: readonly Anchored<ThreadView | null>[];
    boardAnchor: AnchoredPosition;
    parentAllowed: boolean;
  }>
> {
  const result = await discloseSelectedThreads(
    dependencies,
    inputThreadIds,
    inputContext,
    decisions,
    inputSubjectScope,
    snapshotClient,
    { id: boardId, baseline: inputBaseline, expectedRevisions: inputExpectedRevisions, query },
  );
  return { ...result, boardAnchor: result.boardAnchor! };
}

type DiscussionHead = { id: string; title: string | null; openingRevisionId: string };

/** Prepare outside checkout. The Realm edge and both published openings are observed on the
 * caller's single snapshot, including inside command admission before receipt replay. */
export async function prepareDiscussionHeads(
  dependencies: ContentReadDependencies,
  context: ReadContext,
  realmId: string,
  attempt?: CommandAttempt,
) {
  const base = { pool: dependencies.pool, deadline: context.deadline };
  const decisions = await prepareThreadReadDecisions(dependencies.access, {
    actor: context.actor,
    actions: new Set(['realm:read', 'board:read', 'thread:read', 'post:read']),
    context: attempt ? commandAccessContext(base, attempt) : base,
    ...(attempt && { time: attempt.time }),
  });
  return async (client: AccessClient, boardId: string, threadIds: string[]) => {
    if (threadIds.length > 100) throw new RangeError('At most 100 opening headers');
    const heads = new Map<string, DiscussionHead>();
    await discloseSelectedThreads(dependencies, threadIds, context, decisions, undefined, client, {
      id: boardId,
      realmId,
      heads,
    });
    return heads;
  };
}

async function discloseSelectedThreads(
  dependencies: ContentReadDependencies,
  inputThreadIds: readonly string[],
  inputContext: ReadContext,
  decisions: ThreadReadDecisions,
  inputSubjectScope?: { subjectId: string; placeId: string },
  snapshotClient?: AccessClient,
  boardSelection?:
    | Readonly<{
        id: BoardId;
        baseline: BoardView;
        expectedRevisions: ReadonlyMap<string, string>;
        query: string;
      }>
    | Readonly<{ id: BoardId; realmId: string; heads: Map<string, DiscussionHead> }>,
) {
  const boardId = boardSelection?.id;
  const page = boardSelection && 'baseline' in boardSelection ? boardSelection : undefined;
  const headers = boardSelection && 'heads' in boardSelection ? boardSelection : undefined;
  const baseline = page && { ...page.baseline };
  const query = page?.query ?? '';
  const threadIds = [...inputThreadIds];
  const expectedRevisions = new Map(page?.expectedRevisions);
  // Retain the Actor object carrying the Session proof and the original absolute deadline.
  const context: ReadContext = { ...inputContext };
  const subjectScope = inputSubjectScope ? { ...inputSubjectScope } : undefined;
  const ids = [...threadIds];
  if (boardId) ids.push(boardId);
  if (baseline?.realmId) ids.push(baseline.realmId);
  if (headers) ids.push(headers.realmId);
  if (subjectScope) for (const threadId of threadIds) await dependencies.disclosureBarrier?.({ threadId });
  const result = await batchSnapshot(
    dependencies,
    ids,
    context,
    async (client, anchors) => {
      let currentBoard: Row | undefined;
      if (boardId) {
        [currentBoard] = await batchRows(client, 'board', [batchKey(boardId)]);
        if (
          !currentBoard ||
          (baseline && signature(currentBoard) !== signature(boardRowFromView(baseline))) ||
          (headers &&
            (currentBoard.realm_id !== headers.realmId ||
              currentBoard.board_purpose !== 'discussion' ||
              currentBoard.visibility !== 'published'))
        )
          return { items: new Map<string, ThreadView | null>(), parentAllowed: false };
        if (subjectScope && (currentBoard.realm_id ?? GLOBAL_CONTEXT) !== subjectScope.placeId)
          return { items: new Map<string, ThreadView | null>(), parentAllowed: false };
        const realms = currentBoard.realm_id ? await batchRealms(client, [currentBoard.realm_id]) : [];
        const parent = await decideBoardAndRealms(client, decisions, context.actor, [currentBoard], realms);
        if (!parent.boards.get(boardId) || (currentBoard.realm_id && !parent.realms.get(currentBoard.realm_id)))
          return { items: new Map<string, ThreadView | null>(), parentAllowed: false };
      }

      const selected = await visibleThreadRows(
        client,
        decisions,
        context.actor,
        threadIds.map((id) => batchKey(id)),
      );
      const inScope = selected.filter(
        (row) =>
          (!boardId || row.board_id === boardId) &&
          !(boardId && row.video_comment) &&
          (!subjectScope || row.publication_place_id === subjectScope.placeId),
      );
      const admittedBySelectedBoard = (row: Row) =>
        currentBoard !== undefined && publicationRealm(row) === currentBoard.realm_id;
      const publication = await readThreadPublicationBatch(
        client,
        decisions,
        context.actor,
        inScope.filter((row) => !admittedBySelectedBoard(row)),
        anchors,
      );
      const threads = inScope.filter((row) => admittedBySelectedBoard(row) || publication.permits(row));
      const byThread = new Map(threads.map((row) => [row.id, row]));
      const posts = await batchRows(
        client,
        'post',
        threads.filter((row) => row.first_post_id).map((row) => batchKey(row.first_post_id!, row.id)),
      );
      const postByThread = new Map(posts.map((row) => [row.thread_id!, row]));
      const revisions = await batchRows(
        client,
        'revision',
        posts.filter((row) => row.head_id).map((row) => batchKey(row.head_id!, row.thread_id!)),
      );
      const revisionByPost = new Map(revisions.map((row) => [row.parent_id!, row]));
      const threadTombstone = new Map<string, boolean>();
      const postTombstone = new Map<string, boolean>();
      const postPlaceholder = new Map<string, boolean>();
      const postWithheld = new Map<string, boolean>();
      for (const [id, post] of postByThread) {
        const revision = revisionByPost.get(post.id);
        const erased = post.availability === 'erased' || revision?.availability === 'erased';
        const withheld = !erased && isCommittedWithheldReference(post);
        threadTombstone.set(id, erased);
        postTombstone.set(post.id, erased || withheld || post.availability === 'erased');
        postPlaceholder.set(post.id, post.availability === 'erased' || withheld);
        postWithheld.set(post.id, withheld);
      }
      const threadFloor = new Map(
        threads.map((row) => [row.id, contentFloor(row, threadTombstone.get(row.id) ?? false, false)]),
      );
      const postFloor = new Map(
        posts.map((row) => [
          row.id,
          contentFloor(
            row,
            postTombstone.get(row.id) ?? false,
            postPlaceholder.get(row.id) ?? false,
            postWithheld.get(row.id) ?? false,
            revisionByPost.get(row.id)?.revision_restriction ?? null,
          ),
        ]),
      );
      const threadAccess = threads.length
        ? await decisions.decide(client, {
            action: 'thread:read',
            resourceType: 'content.thread',
            ids: threads.map((row) => row.id),
            eligibility: async (_client, ids2) =>
              Object.fromEntries(ids2.map((id) => [id, threadFloor.get(id) === true])),
          })
        : {};
      const postAccess = posts.length
        ? await decisions.decide(client, {
            action: 'post:read',
            resourceType: 'content.post',
            ids: posts.map((row) => row.id),
            eligibility: async (_client, ids2) =>
              Object.fromEntries(ids2.map((id) => [id, postFloor.get(id) === true])),
          })
        : {};
      const passed: string[] = [];
      for (const id of threadIds) {
        const thread = byThread.get(id);
        const post = postByThread.get(id);
        const revision = post ? revisionByPost.get(post.id) : undefined;
        const erased = !!post && (post.availability === 'erased' || revision?.availability === 'erased');
        const withheld = !!postWithheld.get(post?.id ?? '');
        if (
          !thread ||
          !post ||
          !revision ||
          (subjectScope && !revision.subject_ids.includes(subjectScope.subjectId)) ||
          (thread.video_comment &&
            subjectScope &&
            (thread.discussion_subject_id !== subjectScope.subjectId || revision.subject_ids.length !== 1)) ||
          !decisionAllowed(thread, threadAccess[id], context.actor, threadTombstone.get(id) ?? false) ||
          !decisionAllowed(post, postAccess[post.id], context.actor, postTombstone.get(post.id) ?? false) ||
          revision.revision_restriction === 'hard' ||
          (erased && postAccess[post.id]?.explicit !== true && thread.visibility === 'taken_down')
        )
          continue;
        if (
          query &&
          (expectedRevisions.get(id) !== revision.id ||
            post.availability !== 'available' ||
            revision.availability !== 'available')
        )
          continue;
        if (withheld && !postPlaceholder.get(post.id)) continue;
        passed.push(id);
      }
      if (headers) {
        // A readable tombstone or an explicit right to inspect a restricted revision cannot supply a link.
        for (const id of passed) {
          const thread = byThread.get(id)!;
          const post = postByThread.get(id)!;
          const revision = revisionByPost.get(post.id)!;
          if (
            thread.thread_kind !== 'discussion' ||
            thread.publication_place_id !== headers.realmId ||
            thread.visibility !== 'published' ||
            thread.availability !== 'available' ||
            !thread.published_at ||
            post.id !== thread.first_post_id ||
            post.visibility !== 'published' ||
            post.availability !== 'available' ||
            post.restore_until ||
            post.author_erased ||
            revision.availability !== 'available' ||
            revision.revision_restriction !== null ||
            revision.id !== post.head_id
          )
            continue;
          headers.heads.set(id, {
            id,
            title: thread.title,
            openingRevisionId: revision.id,
          });
        }
        return { items: new Map<string, ThreadView | null>(), parentAllowed: true };
      }
      let matched = new Set(passed);
      if (query && passed.length) {
        const matchKeys = passed.map((id) => {
          const post = postByThread.get(id)!;
          const revision = revisionByPost.get(post.id)!;
          return { route: route(post.id), thread_id: id, post_id: post.id, revision_id: revision.id };
        });
        const parameters = { keys: JSON.stringify(matchKeys), query };
        const rows = await client.query<{ thread_id: string; matches: boolean }>(
          matchThreadTextBatch.sql,
          matchThreadTextBatch.params.map((name) => parameters[name as keyof typeof parameters]),
        );
        matched = new Set(rows.rows.filter((row) => row.matches).map((row) => row.thread_id));
      }
      const bodyIds = passed.filter((id) => {
        if (!matched.has(id)) return false;
        const post = postByThread.get(id)!;
        const revision = revisionByPost.get(post.id)!;
        return !postWithheld.get(post.id) && post.availability === 'available' && revision.availability === 'available';
      });
      const bodies = await batchRows(
        client,
        'revision',
        bodyIds.map((id) => {
          const post = postByThread.get(id)!;
          return batchKey(revisionByPost.get(post.id)!.id, id);
        }),
        true,
      );
      const bodyByPost = new Map(bodies.map((row) => [row.parent_id!, row]));
      const output = new Map<string, ThreadView | null>();
      for (const id of passed) {
        const thread = byThread.get(id)!;
        const post = postByThread.get(id)!;
        const revision = bodyByPost.get(post.id) ?? revisionByPost.get(post.id);
        if (!revision) continue;
        const erased = post.availability === 'erased' || revision.availability === 'erased';
        const withheld = !!postWithheld.get(post.id);
        const explicit = postAccess[post.id]?.explicit === true;
        let item: PostEntry | null =
          erased && !explicit ? erasedPlaceholder(post) : itemView(thread, post, revision, erased, withheld);
        if (!item) continue;
        if (context.actor.kind === 'account' && context.actor.accountId === post.author_id) {
          const until = post.restore_until?.getTime() ?? 0;
          if (item.availability === 'erased' && post.restorable && until > dependencies.clock().getTime())
            item = { ...item, restorableUntil: new Date(until).toISOString() };
          if (item.availability === 'withheld' && post.decision_id) item = { ...item, decisionId: post.decision_id };
        }
        output.set(id, {
          id: thread.id,
          route: route(thread.id),
          authorId: thread.author_id!,
          ...(thread.published_by_delegate ? { publishedByDelegate: true } : {}),
          ...(thread.interactive_pilot ? { interactivePilot: true } : {}),
          kind: thread.thread_kind!,
          ...(thread.question ? { question: true } : {}),
          ...(thread.video_comment ? { comment: true } : {}),
          ...(thread.published_at ? { publishedAt: thread.published_at } : {}),
          title: erased ? null : thread.title,
          licence: revision.licence,
          subjectIds: revision.subject_ids,
          boardId: thread.board_id!,
          placeId: thread.publication_place_id!,
          visibility: thread.visibility,
          securityRevision: thread.security_revision,
          availability: thread.availability,
          createdAt: thread.created_at.toISOString(),
          firstPost: item,
        });
        const disclosed = output.get(id)!;
        if (
          subjectScope &&
          thread.thread_kind === 'review' &&
          thread.published_at &&
          thread.visibility === 'published' &&
          thread.availability === 'available' &&
          post.visibility === 'published' &&
          item.availability === 'available' &&
          !revision.revision_restriction &&
          (revision.review_tag_ids?.length || revision.platform_review_tag_ids?.length)
        ) {
          openingTags.set(
            disclosed,
            reviewTagIds(revision.review_tag_ids ?? [], revision.platform_review_tag_ids ?? []),
          );
        }
        contentSourceWitnesses.set(disclosed, fingerprint({ thread, posts: [post], revision })!);
      }
      return { items: output, parentAllowed: true };
    },
    snapshotClient,
  );
  for (const [id, thread] of result.value.items) {
    // A population count stays inside its bounded snapshot and consumes only the requested
    // criterion, authorized separately by the outer Subject review request. Other citation
    // metadata never leaves this scope or takes a foreign read connection here.
    if (thread && !snapshotClient) {
      const current = await readableCitation(dependencies, context, thread);
      const tags = openingTags.get(thread);
      if (tags) openingTags.set(current, tags);
      const witness = contentSourceWitness(thread);
      if (witness) {
        contentSourceWitnesses.set(current, witness);
        contentSourceWitnesses.set(current.firstPost, witness);
      }
      result.value.items.set(id, current);
    }
  }
  if (
    !snapshotClient &&
    [...result.value.items.values()].some((thread) => thread?.interactivePilot) &&
    !(await canReadInteractivePilot(dependencies, context))
  ) {
    for (const [id, thread] of result.value.items) if (thread?.interactivePilot) result.value.items.set(id, null);
  }
  const items = threadIds.map((id) => {
    const partition = result.anchors.get(partitionOf(route(id)))!;
    return {
      value: result.value.items.get(id) ?? null,
      anchor: { partition, epoch: partition.epoch, position: partition.position },
    };
  });
  const boardPartition = boardId ? result.anchors.get(partitionOf(route(boardId))) : undefined;
  return {
    items,
    boardAnchor: boardPartition
      ? { partition: boardPartition, epoch: boardPartition.epoch, position: boardPartition.position }
      : undefined,
    parentAllowed: result.value.parentAllowed,
  };
}

/** Only previously disclosed IDs enter this bounded projection. A missing row cannot
 * grant a fresh reply. No moderator identity, reason or version goes to feed cards. */
async function closedReplies(client: AccessClient, ids: readonly string[]) {
  if (ids.length > 100) throw new RangeError('Reply advice requires a bounded thread window');
  if (!ids.length) return new Set<string>();
  const { rows } = await client.query<{ thread_id: string }>(
    `SELECT chosen.thread_id
       FROM unnest($1::int[], $2::uuid[]) AS chosen(route,thread_id)
       LEFT JOIN content.thread t USING (route,thread_id)
      WHERE t.thread_id IS NULL OR t.reply_lock_reason IS NOT NULL`,
    [ids.map((id) => route(id)), ids],
  );
  return new Set(rows.map((row) => row.thread_id));
}

export async function readReplyClosures(
  deps: Pick<ContentReadDependencies, 'pool'>,
  ids: readonly string[],
  deadline: number,
) {
  if (!ids.length) return { closed: new Set<string>(), anchors: [] };
  const { value, anchors } = await batchSnapshot(deps, ids, { deadline }, (client) => closedReplies(client, ids));
  return {
    closed: value,
    anchors: [...anchors.values()].map((partition) => ({
      partition,
      epoch: partition.epoch,
      position: partition.position,
    })),
  };
}

export type BoardPageActionEvidence = Readonly<{
  createThread: boolean;
  threads: ReadonlyMap<string, Readonly<{ reply: boolean; react: boolean; locked?: boolean }>>;
  anchors: readonly AnchoredPosition[];
}>;

type BoardActionSelection = Readonly<{ board: BoardView; threadIds: readonly string[] }>;

/** Batch current action checks over only the mounted Boards and disclosed threads.
 * The Board opening also requests creation advice for its own Board. */
async function readBoardActions(
  dependencies: ContentReadDependencies,
  selections: readonly BoardActionSelection[],
  context: ReadContext,
  includeCreate: boolean,
) {
  const baselines = new Map(selections.map(({ board }) => [board.id, board]));
  const selectedThreads = new Map(
    selections.flatMap(({ board, threadIds }) => threadIds.map((id) => [id, board.id] as const)),
  );
  const threadIds = [...selectedThreads.keys()];
  const boardIds = [...baselines.keys()];
  const boardActions = new Set(includeCreate ? ['board:read', 'thread:create'] : ['board:read']);
  const realmActions = selections.some(({ board }) => board.realmId !== null) ? ['realm:read'] : [];
  const threadActions = new Set(['post:create', 'reaction:set']);
  const typeActions = new Map<string, ReadonlySet<string>>([
    ['content.board', boardActions],
    ['content.thread', threadActions],
  ]);
  if (realmActions.length) typeActions.set('community.realm', new Set(realmActions));
  const decisions = await prepareThreadReadDecisions(dependencies.access, {
    actor: context.actor,
    actions: new Set([...boardActions, ...realmActions, ...threadActions]),
    typeActions,
    context: { pool: dependencies.pool, deadline: context.deadline },
  });

  const observed = await batchSnapshot(dependencies, [...boardIds, ...threadIds], context, async (client) => {
    const boards = await batchRows(
      client,
      'board',
      boardIds.map((id) => batchKey(id)),
    );
    if (
      boards.length !== boardIds.length ||
      boards.some((board) => signature(board) !== signature(boardRowFromView(baselines.get(board.id)!)))
    )
      return null;
    const realms = await batchRealms(
      client,
      boards.flatMap((board) => board.realm_id ?? []),
    );
    const parent = await decideBoardAndRealms(client, decisions, context.actor, boards, realms);
    if (boards.some((board) => !parent.boards.get(board.id) || (board.realm_id && !parent.realms.get(board.realm_id))))
      return null;

    const threads = await visibleThreadRows(
      client,
      decisions,
      context.actor,
      threadIds.map((id) => batchKey(id)),
    );
    const current = new Set(
      threads
        .filter(
          (row) =>
            row.board_id === selectedThreads.get(row.id) &&
            row.availability === 'available' &&
            row.visibility !== 'taken_down',
        )
        .map((row) => row.id),
    );
    const availableBoards = new Set(
      boards.filter((board) => board.availability === 'available').map((board) => board.id),
    );
    const boardCreate = includeCreate
      ? await decisions.decide(client, {
          action: 'thread:create',
          resourceType: 'content.board',
          ids: boardIds,
          eligibility: async (_client, requested) =>
            Object.fromEntries(requested.map((id) => [id, availableBoards.has(id)])),
        })
      : {};
    const selectedEligibility = async (_client: AccessClient, requested: readonly string[]) =>
      Object.fromEntries(requested.map((id) => [id, current.has(id)]));
    const reply = threadIds.length
      ? await decisions.decide(client, {
          action: 'post:create',
          resourceType: 'content.thread',
          ids: threadIds,
          eligibility: selectedEligibility,
        })
      : {};
    const react = threadIds.length
      ? await decisions.decide(client, {
          action: 'reaction:set',
          resourceType: 'content.thread',
          ids: threadIds,
          eligibility: selectedEligibility,
        })
      : {};
    const closed = await closedReplies(client, [...current]);
    return {
      createThread: boardCreate[boardIds[0]!]?.allowed === true,
      threads: new Map(
        threadIds.map((id) => [
          id,
          {
            reply: current.has(id) && !closed.has(id) && reply[id]?.allowed === true,
            react: current.has(id) && react[id]?.allowed === true,
            ...(closed.has(id) ? { locked: true } : {}),
          },
        ]),
      ),
    };
  });
  if (!observed.value) throw new ContentNotFoundError();
  const anchors = [...observed.anchors.values()].map((partition) => ({
    partition,
    epoch: partition.epoch,
    position: partition.position,
  }));
  return { ...observed.value, anchors };
}

/** The ordinary Board opening projects creation and action advice in one snapshot. */
export async function readBoardPageActionEvidence(
  dependencies: ContentReadDependencies,
  boardId: BoardId,
  baseline: BoardView,
  threadIds: readonly string[],
  context: ReadContext,
): Promise<BoardPageActionEvidence> {
  if (baseline.id !== boardId || threadIds.length > 25 || new Set(threadIds).size !== threadIds.length)
    throw new RangeError('Board action advice requires at most twenty-five unique threads');
  return readBoardActions(dependencies, [{ board: baseline, threadIds }], context, true);
}

/** Realm Home's bounded twenty Boards and three disclosed threads per Board. */
export async function readRealmRecentActionEvidence(
  dependencies: ContentReadDependencies,
  selections: readonly BoardActionSelection[],
  context: ReadContext,
): Promise<BoardPageActionEvidence['threads']> {
  if (selections.length > 21 || selections.some(({ threadIds }) => threadIds.length > 3))
    throw new RangeError('Realm Home action advice exceeds the selected window');
  const evidence = await readBoardActions(dependencies, selections, context, false);
  return evidence.threads;
}

/** A first-page selection may reuse its own authorized opening chain. The
 * selected Post still needs a separate buyer decision on both fresh reads. */
type OpeningEntry = {
  owner: 'reading-page' | 'list';
  admit?: () => Promise<void>;
  read?: (beforeEnrichment: boolean) => Promise<Anchored<PostEntry | null>>;
  // Original identities only. Never carry a permission result into the interval.
  source?: Readonly<{ epoch: number; realmEpoch: number | undefined; witness: string }>;
};
type OpeningCheck = { row: Row; beforeEnrichment: boolean; buyer?: AccessCheck; allowed: boolean };

function atObservationTime(check: AccessCheck, time: AuthoritativeTime): AccessCheck {
  const bounded: AccessCheck = (client) => check(client, time);
  return check.work ? Object.assign(bounded, { work: check.work }) : bounded;
}

async function disclose(
  dependencies: ContentReadDependencies,
  threadId: string,
  context: ReadContext & { authorRealmId?: string },
  postId?: string,
  revisionId?: string,
  threadDetail = false,
  replayedRevisionId?: string,
  subjectScope?: { subjectId: string; placeId: string },
  threadReference = threadDetail,
  beforeFinal?: () => Promise<void>,
  metadataOnly: false | 'draft' | 'post' | 'opening' | 'thread-search' | 'published-opening' = false,
  retain?: RetainContentRead<NativeDisclosed> | ExactBodyRead,
  opening?: ScopedOpening,
  observeBodyBytes?: (bytes: number) => void,
  openingEntry?: OpeningEntry,
): Promise<Anchored<NativeDisclosed | null>> {
  const observed = await snapshot(dependencies, threadId, context, async (client) => {
    if (threadDetail) {
      // Charged Realm/Subject observations keep their per-point native accounting.
      if (!realmSubjectReadRoot(client)) return chain(client, threadId, undefined, undefined, true);
      const thread = await point(client, 'thread', threadId);
      return thread?.first_post_id ? chain(client, threadId, thread.first_post_id) : null;
    }
    return chain(client, threadId, postId, revisionId);
  });
  const initial = observed.value;
  // Scoped Book readers and hosted chapter byte delivery must never acquire pilot content.
  if (initial?.thread.interactive_pilot && (opening || typeof retain === 'object')) return { ...observed, value: null };
  // An ordinary exact reader cannot disclose another author's draft. This
  // immutable opening chain would also have to pass admissible at closing.
  // Do not prepare Realm or grant evidence for a known denial. An issued
  // Book disclosure must still open and verify its own independent source.
  if (
    initial &&
    postId &&
    revisionId &&
    !opening &&
    !threadReference &&
    !replayedRevisionId &&
    (metadataOnly === 'post' || typeof retain === 'object') &&
    [initial.thread, ...initial.posts].some(
      (row) => row.visibility === 'draft' && !admissible(row, context.actor, false),
    )
  )
    return { ...observed, value: null };
  const publication = initial ? await observeThreadPublication(dependencies, initial.thread, context) : null;
  const erased =
    !!initial && (initial.posts[0]?.availability === 'erased' || initial.revision?.availability === 'erased');
  const rows = initial ? [initial.thread, ...initial.posts] : [];
  const erasedProof = erased ? { explicit: false } : undefined;
  const withheld = threadReference && !erased && !!initial?.posts[0] && isCommittedWithheldReference(initial.posts[0]);
  const memberOpening =
    threadDetail &&
    !erased &&
    !withheld &&
    !opening &&
    readingPagePlans.getStore()?.context === context &&
    initial?.thread.thread_kind === 'discussion' &&
    initial.thread.visibility === 'published' &&
    initial.thread.availability === 'available' &&
    initial.posts.length === 1 &&
    initial.posts[0]!.visibility === 'published' &&
    initial.posts[0]!.availability === 'available' &&
    initial.revision?.revision_restriction === null
      ? { observed, publication }
      : undefined;
  // Each selected Post benefit shares an owned native T with its Access checks.
  // Retained observations prepare a fresh round without replacing the original source baseline.
  const withReadChecks = async <T>(
    read: (checks: readonly AccessCheck[]) => Promise<T>,
    selected?: OpeningCheck,
  ): Promise<T> => {
    const metered: RealmSubjectReadContext = context;
    const baseContext: AccessContext = {
      pool: dependencies.pool,
      deadline: context.deadline,
      ...(metered.work ? { work: metered.work } : {}),
    };
    const time =
      context.actor.kind === 'account' &&
      publication &&
      (selected || rows.some((row) => row.kind === 'post' && row.id === postId))
        ? await measureHistory('access_time', () => readNativeAccessTime(baseContext, dependencies.clock))
        : undefined;
    try {
      const accessContext: AccessContext = time ? { ...baseContext, time } : baseContext;
      const checks: AccessCheck[] = [];
      if (publication) {
        for (const row of rows) {
          const withheldReference = threadReference && isCommittedWithheldReference(row);
          const erasureRead =
            withheldReference ||
            row.availability === 'erased' ||
            (erased && (row === initial?.posts[0] || row.visibility === 'taken_down'));
          const placeholder =
            row.kind === 'post' &&
            (row.availability === 'erased' || withheldReference) &&
            !(revisionId && row === initial?.posts[0]);
          const check = await prepare(
            dependencies,
            row,
            context,
            memberOpening ?? { observed, publication },
            erasureRead,
            placeholder,
            row === initial?.posts[0] ? erasedProof : undefined,
            withheldReference,
            accessContext,
            opening,
            row === initial?.posts[0] && initial.revision?.revision_restriction === 'public',
            time && row.kind === 'post' && row.id === postId ? contentPostBenefitForPost(row.id) : undefined,
          );
          checks.push(time ? atObservationTime(check, time) : check);
          if (time && selected && row === selected.row) {
            // The enclosing Thread requires independent ordinary access to
            // its opening. A buyer grant must never make that check pass.
            const buyer = await prepare(
              dependencies,
              row,
              context,
              { observed, publication },
              false,
              false,
              undefined,
              false,
              accessContext,
              undefined,
              false,
              contentPostBenefitForPost(row.id),
            );
            selected.buyer = atObservationTime(buyer, time);
          }
        }
      }
      return await read(checks);
    } finally {
      if (time) releaseOperationalTime(time);
    }
  };
  const exactBody = typeof retain === 'object' ? retain : undefined;
  const discloseCurrent = async (
    client: AccessClient,
    checks: readonly AccessCheck[],
    captureBodyBytes = false,
    closingBody = false,
    selected?: OpeningCheck,
  ): Promise<NativeDisclosed | null> => {
    if (!initial || !publication || checks.length !== rows.length) return null;
    if (context.authorRealmId !== undefined && publication.realmId !== context.authorRealmId) return null;
    const current = await chain(client, threadId, initial.posts[0]?.id, revisionId);
    if (!current) return null;
    const witness = fingerprint(current)!;
    if (fingerprint(initial) !== witness) return null;
    // This keyed policy is checked after the fresh exact chain is selected and
    // before any metadata or body is formed. It has no author or grant bypass.
    if (current.revision?.revision_restriction === 'hard') return null;
    if (opening && 'kind' in opening && !(await opening.source.check(client))) return null;
    if (
      subjectScope &&
      (current.thread.publication_place_id !== subjectScope.placeId ||
        !current.revision?.subject_ids.includes(subjectScope.subjectId))
    )
      return null;
    for (let index = 0; index < rows.length; index++) {
      if (
        !admissible(
          rows[index]!,
          context.actor,
          erased ||
            rows[index]!.availability === 'erased' ||
            (threadReference && isCommittedWithheldReference(rows[index]!)),
          opening,
          rows[index] === current.posts[0] ? current.revision?.revision_restriction : null,
        )
      )
        return null;
      const decide = () => measureHistory('access_check', () => checks[index]!(client));
      if (memberOpening && !selected) {
        const reopened = index === 0 ? current.thread : current.posts[index - 1]!;
        if (!(await withOrdinaryRows(client, context.actor, memberOpening, rows[index]!, reopened, decide)))
          return null;
      } else if (!(await decide())) return null;
    }
    if (selected) {
      const buyer = selected.buyer;
      if (!buyer) throw new Error('Selected opening lacks its buyer check');
      selected.allowed = await measureHistory('access_check', () => buyer(client));
    }
    if (!current.revision || !current.posts[0]) return null;
    if (metadataOnly === 'thread-search') {
      const { thread, revision } = current;
      const post = current.posts[0];
      if (
        thread.availability !== 'available' ||
        !['published', 'protected'].includes(thread.visibility ?? '') ||
        !['published', 'protected'].includes(post.visibility ?? '') ||
        withheld ||
        (!erased && revision.availability !== 'available')
      )
        return null;
      return {
        title: erased ? null : thread.title,
        kind: thread.thread_kind!,
        authorId: thread.author_id!,
        boardId: thread.board_id!,
        openingId: post.id,
        openingAuthorId: post.author_id!,
        openingRevisionId: erased ? null : revision.id,
      };
    }
    if (metadataOnly === 'draft') {
      const post = current.posts[0];
      const revision = current.revision;
      if (
        erased ||
        withheld ||
        post.visibility !== 'draft' ||
        context.actor.kind !== 'account' ||
        post.author_id !== context.actor.accountId ||
        revision.availability !== 'available'
      )
        return null;
      return {
        id: post.id,
        threadId,
        firstPostId: current.thread.first_post_id!,
        revisionId: revision.id,
        authorId: post.author_id,
        kind: current.thread.thread_kind!,
        documentKind: post.id === current.thread.first_post_id ? 'opening' : 'reply',
        title: post.id === current.thread.first_post_id ? (current.thread.title?.slice(0, 512) ?? null) : null,
        savedAt: revision.created_at.toISOString(),
        licence: revision.licence,
        subjectIds: revision.subject_ids,
        mediaIds: revision.media_ids,
        board: {
          id: current.thread.board_id!,
          title: null,
          realmId: publication.realmId,
        },
      };
    }
    if (
      exactBody &&
      (!revisionId ||
        !postId ||
        erased ||
        withheld ||
        current.posts[0].id !== postId ||
        current.revision.id !== revisionId ||
        current.revision.availability !== 'available' ||
        current.revision.sha256?.toString('hex') !== exactBody.expectedSha256)
    )
      return null;
    if (closingBody || metadataOnly === 'post' || metadataOnly === 'opening' || metadataOnly === 'published-opening') {
      const post = current.posts[0];
      const revision = current.revision;
      if (erased || withheld || revision.availability !== 'available') return null;
      if (
        metadataOnly === 'opening' &&
        (current.thread.availability !== 'available' ||
          (current.thread.visibility !== 'published' && current.thread.visibility !== 'protected'))
      )
        return null;
      if (
        metadataOnly === 'published-opening' &&
        (current.thread.availability !== 'available' ||
          current.thread.visibility !== 'published' ||
          post.visibility !== 'published' ||
          post.id !== current.thread.first_post_id ||
          revision.revision_restriction !== null)
      )
        return null;
      if (revision.sha256 === null) throw new Error('Live revision is missing its body digest');
      const fullTitle = post.id === current.thread.first_post_id ? current.thread.title : null;
      return {
        id: post.id,
        threadId,
        revisionId: revision.id,
        authorId: post.author_id!,
        ...(post.published_by_delegate ? { publishedByDelegate: true } : {}),
        ...(current.thread.interactive_pilot ? { interactivePilot: true } : {}),
        createdAt: post.created_at.toISOString(),
        isReply: post.parent_id !== null,
        licence: revision.licence,
        sha256: revision.sha256.toString('hex'),
        visibility: post.visibility,
        kind: current.thread.thread_kind!,
        documentKind: post.id === current.thread.first_post_id ? 'opening' : 'reply',
        fullTitle,
        // Chapter and linked-Subject labels are capped at 512 UTF-16 units.
        title: fullTitle?.slice(0, 512).replace(/[\uD800-\uDBFF]$/u, '') ?? null,
        subjectIds: revision.subject_ids,
      };
    }
    // The receipt names one exact revision. That replay is the erased-metadata
    // proof for that revision alone; taken down and every other check still deny.
    const replayAuthorizes =
      replayedRevisionId !== undefined &&
      revisionId === replayedRevisionId &&
      current.revision.id === replayedRevisionId;
    if (
      erasedProof &&
      !erasedProof.explicit &&
      ((revisionId && !replayAuthorizes) ||
        [current.thread, ...current.posts].some(
          (row) => row.visibility === 'taken_down' && !(threadReference && isCommittedWithheldReference(row)),
        ))
    )
      return null;
    // Logical erasure suppresses retained bytes for both head and exact reads.
    // Available bytes are loaded only after every container and Access check passes.
    const document =
      !erased && !withheld && !observeBodyBytes && !exactBody && !selected
        ? readingDocument(context, current, observed.anchor.epoch, witness)
        : undefined;
    const revision =
      erased || withheld || document?.body
        ? current.revision
        : await point(
            client,
            'revision',
            current.revision.id,
            threadId,
            true,
            false,
            context.translationRevisionId === current.revision.id,
          );
    if (!revision || revision.parent_id !== current.posts[0].id) return null;
    let item: PostEntry | null =
      erasedProof && !erasedProof.explicit && !replayAuthorizes
        ? erasedPlaceholder(current.posts[0])
        : itemView(
            current.thread,
            current.posts[0],
            revision,
            erased,
            withheld,
            document,
            !!exactBody || !!(opening && 'membership' in opening),
          );
    if (!item) return null;
    if (captureBodyBytes && item.availability === 'available' && revision.body)
      observeBodyBytes?.(revision.body.byteLength);
    const post = current.posts[0];
    if (context.actor.kind === 'account' && context.actor.accountId === post.author_id) {
      const until = post.restore_until?.getTime() ?? 0;
      if (item.availability === 'erased' && post.restorable && until > dependencies.clock().getTime())
        item = { ...item, restorableUntil: new Date(until).toISOString() };
      if (item.availability === 'withheld' && post.decision_id) item = { ...item, decisionId: post.decision_id };
    }
    if (!threadDetail) return item;
    const thread = current.thread;
    if (
      thread.thread_kind === 'review' &&
      thread.first_post_id === post.id &&
      thread.availability === 'available' &&
      thread.visibility === 'published' &&
      item.availability === 'available' &&
      item.visibility === 'published' &&
      !revision.revision_restriction &&
      context.actor.kind === 'account' &&
      context.actor.requestedBy === null &&
      context.actor.accountId === post.author_id &&
      revision.review_tag_ids &&
      revision.platform_review_tag_ids
    ) {
      reviewSelections.set(item, { author: revision.review_tag_ids, automatic: revision.platform_review_tag_ids });
    }
    return {
      id: thread.id,
      route: route(thread.id),
      authorId: thread.author_id!,
      ...(thread.published_by_delegate ? { publishedByDelegate: true } : {}),
      ...(thread.interactive_pilot ? { interactivePilot: true } : {}),
      kind: thread.thread_kind!,
      ...(thread.question ? { question: true } : {}),
      ...(thread.video_comment ? { comment: true } : {}),
      ...(thread.published_at ? { publishedAt: thread.published_at } : {}),
      title: erased ? null : thread.title,
      licence: revision.licence,
      subjectIds: revision.subject_ids,
      boardId: thread.board_id!,
      placeId: thread.publication_place_id!,
      visibility: thread.visibility,
      securityRevision: thread.security_revision,
      availability: thread.availability,
      createdAt: thread.created_at.toISOString(),
      firstPost: item,
    };
  };
  const first = initial?.posts[0];
  const openingSource =
    openingEntry?.owner === 'reading-page' &&
    threadDetail &&
    publication &&
    context.actor.kind === 'account' &&
    context.actor.requestedBy === null &&
    readingPagePlans.getStore()?.context === context &&
    !dependencies.disclosureBarrier &&
    !dependencies.pageDisclosureBarrier &&
    initial?.posts.length === 1 &&
    first?.id === initial.thread.first_post_id &&
    first?.parent_id === null
      ? { epoch: observed.anchor.epoch, realmEpoch: publication.anchors[0]?.epoch, witness: fingerprint(initial)! }
      : undefined;
  const disclosed = await withReadChecks(async (checks) => {
    await dependencies.disclosureBarrier?.({ threadId, ...(postId === undefined ? {} : { postId }) });
    let current = await snapshot(dependencies, threadId, context, (client) =>
      discloseCurrent(client, checks, observeBodyBytes !== undefined),
    );
    // The composer always selects and closes its interval before exposing the
    // Thread. Place private admission inside that fence. A partial set must
    // still close the original opening separately through finishRoot.
    if (
      beforeFinal &&
      openingEntry &&
      openingSource &&
      memberOpening &&
      initial?.revision?.availability === 'available' &&
      !initial.revision.vote_citation &&
      current.anchor.epoch === openingSource.epoch &&
      current.value &&
      'firstPost' in current.value &&
      current.value.firstPost.availability === 'available' &&
      readCitationDisclosure(current.value) === 'absent'
    ) {
      openingEntry.admit = beforeFinal;
    } else if (beforeFinal && current.value) {
      if (!(await publication!.recheck())) return { ...current, value: null };
      await beforeFinal();
      const scope = currentRealmDisclosureScope();
      if (scope) {
        delete scope.associationCheck;
        delete scope.accessCheck;
      }
      current = await snapshot(dependencies, threadId, context, (client) => discloseCurrent(client, checks));
    }
    // Bytes leave only after the independently anchored publication authorities remain current.
    if (current.value && !(await publication!.recheck())) return { ...current, value: null };
    if (metadataOnly === false && current.value && !('firstPostId' in current.value))
      current = {
        ...current,
        value: await readableCitation(dependencies, context, current.value as PostEntry | ThreadView),
      };
    return current;
  });
  // Retained observations keep the original source rows, renew any owned buyer
  // read time and prepare fresh Realm evidence. Initial cached associations
  // cannot survive final revalidation.
  const retainCurrent =
    typeof retain === 'function'
      ? retain
      : (retain?.close as unknown as RetainContentRead<NativeDisclosed> | undefined);
  const finish = (qualify?: (client: AccessClient) => Promise<void>, selected?: OpeningCheck) =>
    realmDisclosure.run({}, () =>
      withReadChecks(async (checks) => {
        if (selected?.beforeEnrichment) await dependencies.disclosureBarrier?.({ threadId, postId: selected.row.id });
        let final = await snapshot(dependencies, threadId, context, async (client) => {
          const value = await discloseCurrent(client, checks, false, exactBody !== undefined, selected);
          if (value) await qualify?.(client);
          return value;
        });
        if (final.anchor.epoch !== observed.anchor.epoch) return { ...final, value: null };
        if (final.value && !(await publication!.recheck())) return { ...final, value: null };
        if (!exactBody && metadataOnly === false && final.value && !('firstPostId' in final.value))
          final = {
            ...final,
            value: await readableCitation(dependencies, context, final.value as PostEntry | ThreadView),
          };
        return final;
      }, selected),
    );
  retainCurrent?.((qualify) => finish(qualify));
  if (
    openingEntry &&
    openingSource &&
    disclosed.value &&
    'firstPost' in disclosed.value &&
    readCitationDisclosure(disclosed.value) === 'absent' &&
    openingSource.epoch === disclosed.anchor.epoch
  )
    openingEntry.source = openingSource;
  if (
    openingEntry &&
    disclosed.value &&
    threadDetail &&
    !beforeFinal &&
    context.actor.kind === 'account' &&
    !(context as RealmSubjectReadContext).work &&
    initial?.thread.thread_kind === 'discussion' &&
    initial.thread.visibility === 'published' &&
    initial.thread.availability === 'available' &&
    initial.posts.length === 1 &&
    first !== undefined &&
    first.id === initial.thread.first_post_id &&
    first.parent_id === null &&
    first.visibility === 'published' &&
    first.availability === 'available' &&
    initial.revision?.availability === 'available' &&
    initial.revision.revision_restriction === null
  ) {
    openingEntry.read = async (beforeEnrichment) => {
      const selected = { row: first, beforeEnrichment, allowed: false };
      const current = await finish(undefined, selected);
      if (!current.value || !('firstPost' in current.value)) throw new ContentNotFoundError();
      const value = selected.allowed ? current.value.firstPost : null;
      if (value) contentSourceWitnesses.set(value, fingerprint(initial)!);
      return { value, anchor: current.anchor };
    };
  }
  if (metadataOnly === false && disclosed.value && !('firstPostId' in disclosed.value)) {
    const witness = fingerprint(initial)!;
    contentSourceWitnesses.set(disclosed.value, witness);
    if ('firstPost' in disclosed.value) contentSourceWitnesses.set(disclosed.value.firstPost, witness);
  }
  return disclosed;
}

export type CurrentCitationQuestion = {
  id: string;
  label: string;
  revision: number;
  realmId?: string;
  scale: { min: number; max: number; displayStep: number };
};
const currentCitationQuestions = new WeakMap<object, CurrentCitationQuestion[]>();
export function readCitationQuestions(post: PostEntry): CurrentCitationQuestion[] {
  return currentCitationQuestions.get(post) ?? [];
}

const citationDisclosure = new WeakMap<object, 'absent' | 'visible' | 'withheld'>();

function citationPost(value: PostEntry | ThreadView): PostEntry {
  return 'firstPost' in value ? value.firstPost : value;
}

/** The public context projector may distinguish a missing citation from one
 * removed by native question disclosure without exposing a private question. */
export function readCitationDisclosure(value: PostEntry | ThreadView): 'absent' | 'visible' | 'withheld' {
  const post = citationPost(value);
  return citationDisclosure.get(post) ?? ('voteCitation' in post && post.voteCitation ? 'visible' : 'absent');
}

/** Independently anchored question authorization runs only after content releases
 * its snapshots. An unreadable question suppresses the citation, preserving the
 * ordinary post and its own disclosure checks; unavailable authority propagates. */
async function readableCitation<T extends PostEntry | ThreadView>(
  dependencies: ContentReadDependencies,
  context: ReadContext,
  value: T,
): Promise<T> {
  const post = citationPost(value);
  const citations = 'voteCitation' in post ? revisionCitations(post) : [];
  if (!citations.length || post.availability !== 'available') {
    citationDisclosure.set(post, 'absent');
    return value;
  }
  const visible: ReviewVoteCitation[] = [];
  const currentQuestions: CurrentCitationQuestion[] = [];
  for (const citation of citations) {
    if (citation.questionId === STANDARD_QUESTION_ID) {
      visible.push(citation);
      continue;
    }
    try {
      const row = await readVisibleRatingQuestion(dependencies, context.actor, citation.questionId, context.deadline);
      if (row) {
        const { id, label, revision, scale, realmId } = ratingQuestionView(row);
        currentQuestions.push({ id, label, revision, scale, ...(realmId ? { realmId } : {}) });
        visible.push(citation);
      }
    } catch (error) {
      if (!(error instanceof ProblemError && error.code === 'not_found')) throw error;
    }
  }
  if (visible.length === citations.length) {
    currentCitationQuestions.set(post, currentQuestions);
    citationDisclosure.set(post, 'visible');
    return value;
  }
  const filtered = { ...post, ...citationFields(visible) };
  if (visible.length < 2) delete filtered.voteCitations;
  const selection = reviewSelections.get(post);
  if (selection) reviewSelections.set(filtered, selection);
  currentCitationQuestions.set(filtered, currentQuestions);
  citationDisclosure.set(filtered, visible.length ? 'visible' : 'withheld');
  return ('firstPost' in value ? { ...value, firstPost: filtered } : filtered) as T;
}

function erasedPlaceholder(post: Row): ErasedPlaceholder {
  return {
    id: post.id,
    threadId: post.thread_id!,
    route: route(post.id),
    parentId: post.parent_id,
    removed: true,
    availability: 'erased',
    body: null,
    sha256: null,
  };
}

function itemView(
  thread: Row,
  post: Row,
  revision: Row,
  erased: boolean,
  withheld = false,
  document?: ReturnType<typeof readingDocument>,
  canonicalBody = false,
): ItemView | WithheldPostEntry | null {
  const metadata = {
    id: post.id,
    threadId: post.thread_id!,
    route: route(post.id),
    authorId: post.author_id!,
    ...(post.published_by_delegate ? { publishedByDelegate: true as const } : {}),
    parentId: post.parent_id,
    licence: revision.licence,
    subjectIds: revision.subject_ids,
    boardId: revision.board_id!,
    visibility: post.visibility,
    securityRevision: post.security_revision,
    createdAt: post.created_at.toISOString(),
    revisedAt: post.revised_at === null ? null : post.revised_at.toISOString(),
    mediaIds: revision.media_ids,
    ...citationFields(
      erased || withheld || !revision.vote_citation
        ? []
        : Array.isArray(revision.vote_citation)
          ? revision.vote_citation
          : [revision.vote_citation],
    ),
    revisionId: revision.id,
  };
  if (erased) return { ...metadata, removed: true, body: null, sha256: null, availability: 'erased' };
  if (withheld) return { ...metadata, removed: true, body: null, sha256: null, availability: 'withheld' };
  if (revision.sha256 === null) throw new Error('Live revision is missing its body digest');
  if (revision.availability !== 'available' || (!revision.body && !document?.body)) return null;
  const sha256 = revision.sha256.toString('hex');
  if (document && document.digest !== sha256) return null;
  // Keep cold normalization and digest validation outside the Post checkout.
  // Only exact chapter reads need a canonical representation after disclosure.
  const text = document?.body ? undefined : revision.body!.toString('utf8');
  const body: AvailablePayload['body'] =
    document?.body ?? (canonicalBody ? recentCanonicalDocument(text!) : undefined) ?? JSON.parse(text!);
  if (document && !document.body && document.documents.size < publishedPageLimit)
    document.documents.set(document.key, body);
  return {
    ...metadata,
    body,
    sha256,
    availability: 'available',
    ...(thread.interactive_pilot && isInteractivePresentation(revision.interactive_presentation)
      ? { presentation: revision.interactive_presentation }
      : {}),
    ...(revision.translations ? { translations: revision.translations } : {}),
    ...(revision.translation_body ? { translation: JSON.parse(revision.translation_body.toString('utf8')) } : {}),
  };
}

function isPlaceholder(target: { readonly id: string }): target is ErasedPlaceholder {
  return isErasedPlaceholder(target as StoredItemView | ErasedPlaceholder);
}

/** One partition seek for the account viewer's slots. Anonymous responses omit the field. */
export async function withViewerReactions<T extends { readonly id: string }>(
  dependencies: Pick<ContentReadDependencies, 'pool'>,
  actor: Actor,
  targets: readonly T[],
  family: ReactionFamily | ((target: T) => ReactionFamily),
  deadline: number,
): Promise<readonly (T & { viewerReaction?: ViewerReactionKind | null })[]> {
  if (actor.kind !== 'account' || targets.length === 0) return targets;
  const unique = new Map<string, Resource<ReactionFamily>>();
  const keys = targets.map((target) => {
    if (isPlaceholder(target)) return null;
    const resource = { family: typeof family === 'string' ? family : family(target), id: target.id };
    const key = resourceKey(resource);
    unique.set(key, resource);
    return key;
  });
  if (!unique.size) return targets;
  if (unique.size > 100) throw new RangeError('At most 100 viewer reaction targets');
  const home = routeOf(actor.accountId);
  if (home === null) throw new TypeError('Invalid content identity');
  const resources = [...unique.values()];
  const rows = await withReadConnection(dependencies.pool, deadline, ({ client }) =>
    nativeSourceQuery(client, viewerReactions, {
      route: home,
      actor_id: actor.accountId,
      target_ids: resources.map(({ id }) => id),
      target_kinds: resources.map(({ family }) => family),
    }),
  );
  const kinds = new Map<string, ViewerReactionKind>();
  for (const { targetId: id, targetKind: family, kind } of rows) {
    if (!id || !family || typeof kind !== 'string' || !reactionKinds().has(kind))
      throw new TypeError('Invalid reaction kind');
    kinds.set(resourceKey({ family, id }), kind as ViewerReactionKind);
  }
  return targets.map((target, index) => {
    const key = keys[index];
    return key ? { ...target, viewerReaction: kinds.get(key) ?? null } : target;
  });
}

export type ReactionCountFreshness = Readonly<{ epoch: number; position: string }>;
type ReactionCountMap = Partial<Record<ViewerReactionKind, number>>;
export type SubjectReactionKind = ViewerReactionKind;
export type SubjectReactionCount = Readonly<{ kind: SubjectReactionKind; count: number }>;
export type SubjectReactionCounts = readonly SubjectReactionCount[];
type Counted<T> = T extends ErasedPlaceholder & { readonly revisionId?: never }
  ? T
  : T & { readonly reactions: ReactionCountMap };

type ReactionCountProjection<T extends { readonly id: string }> = Readonly<{
  items: readonly Counted<T>[];
  reactionsAsOf: ReactionCountFreshness | null;
  /** Targets with at least one installed aggregate row and its oldest row watermark.
   * An absent target row does not prove a zero count and remains unavailable. */
  targetFreshness: readonly Readonly<{ id: string; source: ReactionCountFreshness }>[];
}>;

async function readReactionCountProjection<T extends { readonly id: string }>(
  dependencies: ContentReadDependencies,
  targets: readonly T[],
  deadline: number,
): Promise<ReactionCountProjection<T>> {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    if (isPlaceholder(target) || seen.has(target.id)) continue;
    seen.add(target.id);
    ids.push(target.id);
  }
  if (ids.length > 100) throw new RangeError('At most 100 reaction count targets');
  const sums = new Map<string, Map<ViewerReactionKind, number>>();
  const targetSources = new Map<string, ReactionCountFreshness>();
  let oldest: { epoch: number; position: bigint } | null = null;
  if (ids.length) {
    const parameters = { target_ids: ids, routes: ids.map(route) };
    const rows = await withReadConnection(dependencies.pool, deadline, ({ client }) =>
      client.query<(typeof pageCounts)['~reylo']['element']>(
        pageCounts.sql,
        pageCounts.params.map((name) => parameters[name as keyof typeof parameters]),
      ),
    );
    for (const row of rows.rows) {
      const kind = row.kind;
      if (typeof row.targetId !== 'string' || typeof kind !== 'string' || !reactionKinds().has(kind))
        throw new TypeError('Invalid reaction count');
      if (!Number.isSafeInteger(row.count) || row.count < 0) throw new TypeError('Invalid reaction count');
      if (!Number.isSafeInteger(row.sourceEpoch) || row.sourceEpoch < 1) throw new TypeError('Invalid reaction count');
      const position = BigInt(row.sourcePosition);
      if (position < 1n) throw new TypeError('Invalid reaction count');
      const counted = sums.get(row.targetId) ?? new Map<ViewerReactionKind, number>();
      const reactionKind = kind as ViewerReactionKind;
      counted.set(reactionKind, (counted.get(reactionKind) ?? 0) + row.count);
      sums.set(row.targetId, counted);
      const targetOldest = targetSources.get(row.targetId);
      if (
        targetOldest === undefined ||
        row.sourceEpoch < targetOldest.epoch ||
        (row.sourceEpoch === targetOldest.epoch && position < BigInt(targetOldest.position))
      ) {
        targetSources.set(row.targetId, { epoch: row.sourceEpoch, position: position.toString() });
      }
      if (
        oldest === null ||
        row.sourceEpoch < oldest.epoch ||
        (row.sourceEpoch === oldest.epoch && position < oldest.position)
      ) {
        oldest = { epoch: row.sourceEpoch, position };
      }
    }
  }
  return {
    items: targets.map((target) => {
      if (isPlaceholder(target)) return target;
      const counted = sums.get(target.id);
      const reactions: ReactionCountMap = {};
      for (const kind of REACTION_KINDS) {
        const count = counted?.get(kind) ?? 0;
        if (count > 0) reactions[kind] = count;
      }
      return { ...target, reactions };
    }) as Counted<T>[],
    reactionsAsOf: oldest === null ? null : { epoch: oldest.epoch, position: oldest.position.toString() },
    targetFreshness: [...targetSources].map(([id, source]) => ({ id, source })),
  };
}

/** One page of keyed aggregate lookups. Zero kinds are omitted.
 * The freshness is the oldest source watermark among the count rows actually read. */
export async function withReactionCounts<T extends { readonly id: string }>(
  dependencies: ContentReadDependencies,
  targets: readonly T[],
  deadline: number,
): Promise<{
  readonly items: readonly Counted<T>[];
  readonly reactionsAsOf: ReactionCountFreshness | null;
}> {
  const projection = await readReactionCountProjection(dependencies, targets, deadline);
  return { items: projection.items, reactionsAsOf: projection.reactionsAsOf };
}

/** The native page projection exposes each target's aggregate watermark without
 * treating a missing aggregate row as an exact zero. Existing feed callers keep their established return shape. */
export async function withReactionCountsAndCoverage<T extends { readonly id: string }>(
  dependencies: ContentReadDependencies,
  targets: readonly T[],
  deadline: number,
): Promise<ReactionCountProjection<T>> {
  return readReactionCountProjection(dependencies, targets, deadline);
}

/** Keep the final disclosed source and the reaction fields read before that last check. */
export function retainCurrentReactions<T extends object, E extends object>(current: T, enriched: E): T & E {
  return {
    ...enriched,
    ...current,
    ...('reactions' in enriched ? { reactions: enriched.reactions } : {}),
    ...('viewerReaction' in enriched ? { viewerReaction: enriched.viewerReaction } : {}),
  } as T & E;
}

/** Read at most five relayed subject totals per id with one statement for the page. */
export async function readSubjectReactionCounts(
  dependencies: Pick<ContentReadDependencies, 'pool'>,
  subjectIds: readonly string[],
  deadline?: number,
): Promise<Map<string, SubjectReactionCounts>> {
  if (subjectIds.length < 1 || subjectIds.length > 100)
    throw new RangeError('Subject reaction count reads require 1 to 100 ids');
  const ids = [...new Set(subjectIds)];
  const parameters = { target_ids: ids, routes: ids.map(route) };
  const counts = new Map(ids.map((id) => [id, [] as SubjectReactionCount[]]));
  const read = (client: AccessClient) =>
    client.query<(typeof pageSubjectReactionCounts)['~reylo']['element']>(
      pageSubjectReactionCounts.sql,
      pageSubjectReactionCounts.params.map((name) => parameters[name as keyof typeof parameters]),
    );
  const result =
    deadline === undefined
      ? await withConnection(dependencies.pool, read)
      : await withReadConnection(dependencies.pool, deadline, ({ client }) => read(client));
  for (const row of result.rows) {
    if (typeof row.targetId !== 'string' || typeof row.kind !== 'string' || !reactionKinds().has(row.kind))
      throw new TypeError('Invalid subject reaction count');
    if (!Number.isSafeInteger(row.count) || row.count < 0) throw new TypeError('Invalid subject reaction count');
    const counted = counts.get(row.targetId);
    if (!counted) throw new TypeError('Unexpected subject reaction count target');
    if (row.count > 0) counted.push({ kind: row.kind as SubjectReactionKind, count: row.count });
  }
  return counts;
}

export async function readThread(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  context: ReadContext & { authorRealmId?: string },
  retain?: RetainContentRead<ThreadView>,
): Promise<Anchored<ThreadView | null>> {
  return observeThreadRoot(dependencies, threadId, context, retain);
}

function observeThreadRoot(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  context: ReadContext & { authorRealmId?: string },
  retain?: RetainContentRead<ThreadView>,
  openingEntry?: OpeningEntry,
): Promise<Anchored<ThreadView | null>> {
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        threadId,
        context,
        undefined,
        undefined,
        true,
        undefined,
        undefined,
        true,
        threadReadAdmission.getStore(),
        false,
        retain as unknown as RetainContentRead<NativeDisclosed> | undefined,
        undefined,
        undefined,
        openingEntry,
      )) as Anchored<ThreadView | null>,
  );
}

/** Retain the same Thread, Board and opening disclosure for Search without projecting document bytes. */
export function readThreadSearchMetadata(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  context: ReadContext & { authorRealmId?: string },
  retain?: RetainContentRead<NativeThreadSearchMetadata>,
): Promise<Anchored<NativeThreadSearchMetadata | null>> {
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        threadId,
        context,
        undefined,
        undefined,
        true,
        undefined,
        undefined,
        true,
        undefined,
        'thread-search',
        retain as unknown as RetainContentRead<NativeDisclosed> | undefined,
      )) as Anchored<NativeThreadSearchMetadata | null>,
  );
}

/** Apply the exact Thread and opening checks without reading the document or resolving citations. */
export async function readThreadOpeningMetadata(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  context: ReadContext,
  retain?: RetainContentRead<NativePostMetadata>,
): Promise<NativePostMetadata | null> {
  const observed = await withRealmDisclosureScope(() =>
    disclose(
      dependencies,
      threadId,
      context,
      undefined,
      undefined,
      true,
      undefined,
      undefined,
      true,
      undefined,
      'opening',
      retain as unknown as RetainContentRead<NativeDisclosed> | undefined,
    ),
  );
  const value = observed.value;
  return value && 'documentKind' in value && 'sha256' in value ? value : null;
}
/** Retain the current published opening under ordinary viewer disclosure and its exact Realm. */
export async function readPublishedThreadOpeningMetadata(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  context: ReadContext & { authorRealmId: string },
  retain: RetainContentRead<NativePostMetadata>,
): Promise<Anchored<NativePostMetadata | null>> {
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        threadId,
        context,
        undefined,
        undefined,
        true,
        undefined,
        undefined,
        true,
        undefined,
        'published-opening',
        retain as RetainContentRead<NativeDisclosed>,
      )) as Anchored<NativePostMetadata | null>,
  );
}
/** Subject listings use the same final thread, post, board and Access checks as exact thread reads, then
 * confirm the current subject reference and board's current Global/Realm placement in that snapshot. */
export async function readSubjectThread(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  subjectId: string,
  placeId: string,
  context: ReadContext,
): Promise<Anchored<ThreadView | null>> {
  return (await disclose(dependencies, threadId, context, undefined, undefined, true, undefined, {
    subjectId,
    placeId,
  })) as Anchored<ThreadView | null>;
}

/** The same current Subject/place constraints as a point read, with native Board,
 * opening-post and Access evaluation batched across the selected thread keys. */
export function readSubjectThreads(
  dependencies: ContentReadDependencies,
  threadIds: readonly ThreadId[],
  subjectId: string,
  placeId: string,
  context: ReadContext,
): Promise<readonly Anchored<ThreadView | null>[]> {
  return discloseThreadBatch(dependencies, threadIds, context, { subjectId, placeId });
}

/** For a bounded total, read the candidate range and ordinary Content disclosure from a single physical cut. */
export async function withSubjectThreadPopulation<T>(
  dependencies: ContentReadDependencies,
  context: ReadContext,
  subjectId: string,
  placeId: string,
  read: (
    client: AccessClient,
    disclose: (ids: readonly ThreadId[]) => Promise<readonly Anchored<ThreadView | null>[]>,
    time: AuthoritativeTime,
  ) => Promise<T>,
): Promise<T> {
  // Prepare the actor once before pinning the Content checkout. Every batch checks the
  // same database instant and uses the selected snapshot to verify the prepared evidence.
  const time = await readNativeAccessTime({ pool: dependencies.pool, deadline: context.deadline }, dependencies.clock);
  try {
    const decisions = await prepareBoardPageDecisions(dependencies, context, false, time);
    return await withReadTransaction(
      dependencies.pool,
      (client) =>
        read(
          client,
          (ids) => discloseThreadBatch(dependencies, ids, context, { subjectId, placeId }, { client, decisions }),
          time,
        ),
      context.deadline,
    );
  } finally {
    releaseOperationalTime(time);
  }
}
/** Internal exact-opening evidence. This shares the ordinary native resources,
 * board observation, ancestry, account fences and Access evaluator. It loads no
 * document bytes and cannot enumerate candidates or establish census coverage.
 */
export async function prepareRealmSubjectThreadDisclosure(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  candidate: Readonly<{ threadId: string; openingPostId: string; subjectId: string }>,
  realmId: string,
  context: RealmSubjectReadContext,
): Promise<
  Readonly<{
    state: 'positive' | 'absent' | 'withheld';
    signature: string | null;
    anchors: readonly AnchoredPosition[];
    final(): Promise<Readonly<{ signature: string; anchors: readonly AnchoredPosition[] }> | null>;
  }>
> {
  const observed = await snapshot(dependencies, candidate.threadId, context, async (client) => {
    const thread = await point(client, 'thread', candidate.threadId);
    return thread?.first_post_id ? chain(client, candidate.threadId, thread.first_post_id) : null;
  });
  const initial = observed.value;
  const unavailable = {
    state: 'withheld' as const,
    signature: null,
    anchors: [],
    final: async () => null,
  };
  if (!initial?.revision || !initial.posts[0] || initial.revision.revision_restriction === 'hard') return unavailable;
  const publication = await observeThreadPublication(dependencies, initial.thread, context);
  if (!publication) return unavailable;
  const rows = [initial.thread, ...initial.posts];
  const checks: AccessCheck[] = [];
  for (const row of rows) {
    // Exact positive evidence never comes from erased or withheld placeholders.
    if (!['published', 'protected'].includes(row.visibility) || row.availability !== 'available') return unavailable;
    checks.push(
      await prepare(
        dependencies,
        row,
        context,
        { observed, publication },
        false,
        false,
        undefined,
        false,
        undefined,
        undefined,
        row === initial.posts[0] && initial.revision.revision_restriction === 'public',
      ),
    );
  }
  if (initial.revision.availability !== 'available') return unavailable;
  const sourceSignature = (value: Chain) =>
    JSON.stringify([
      fingerprint(value),
      value.revision?.subject_ids,
      value.revision?.sha256?.toString('hex'),
      value.revision?.licence,
    ]);
  const baseline = sourceSignature(initial);
  const allowed = async (client: AccessClient) => {
    const current = await chain(client, candidate.threadId, initial.posts[0]!.id);
    if (!current || sourceSignature(current) !== baseline) return false;
    for (let index = 0; index < checks.length; index++) if (!(await checks[index]!(client))) return false;
    return true;
  };
  if (!(await snapshot(dependencies, candidate.threadId, context, allowed)).value) return unavailable;
  if (!(await publication.recheck())) return unavailable;
  const exact =
    initial.thread.first_post_id === candidate.openingPostId &&
    initial.posts[0].id === candidate.openingPostId &&
    initial.posts[0].parent_id === null &&
    initial.revision.parent_id === candidate.openingPostId &&
    initial.revision.board_id === initial.thread.board_id &&
    initial.revision.subject_ids.includes(candidate.subjectId) &&
    publication.realmId === realmId;
  return {
    state: exact ? 'positive' : 'absent',
    signature: createHash('sha256').update(baseline).digest('hex'),
    anchors: [observed.anchor, ...publication.anchors],
    async final() {
      // Reuse the original baseline. Re-reading cannot bless a changed source.
      const current = await snapshot(dependencies, candidate.threadId, context, allowed);
      if (
        !current.value ||
        current.anchor.epoch !== observed.anchor.epoch ||
        current.anchor.position < observed.anchor.position ||
        !(await publication.recheck())
      )
        return null;
      return {
        signature: createHash('sha256').update(baseline).digest('hex'),
        anchors: [current.anchor],
      };
    },
  };
}

/** A delivery worker has a recipient account, without a client or delegated session. */
export async function realmReadableByAccount(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  accountId: string,
  realmId: string,
  context: Pick<ReadContext, 'deadline'>,
): Promise<boolean> {
  const realmRoute = routeOf(realmId);
  if (realmRoute === null) return false;
  const identity = { route: realmRoute, id: realmId };
  try {
    const decisions = await accountStandingCheck(dependencies.access, {
      accountId,
      action: 'realm:read',
      target: { ...identity, eligibility: realmReadEligibility(identity) },
      context: { pool: dependencies.pool, deadline: context.deadline },
    });
    return decisions[realmId] === true;
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'not_found') return false;
    throw error;
  }
}

/** An erased public parent can stand in the path to a reply. Access must still
 * admit the placeholder, the reply itself and every other row in the chain. */
function isErasedReplyAncestor(thread: Row, post: Row, ancestor: Row): boolean {
  return (
    ancestor.kind === 'post' &&
    ancestor !== post &&
    ancestor.id !== thread.first_post_id &&
    ancestor.availability === 'erased' &&
    ancestor.visibility === 'published' &&
    ancestor.revision_restriction === null &&
    post.availability === 'available' &&
    (post.visibility === 'published' || post.visibility === 'protected')
  );
}

/** Send-time disclosure uses the ordinary read resources and current account standing,
 * without constructing a bearer principal. Release every observation before Access checks. */
export async function postReadableByAccount(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  accountId: string,
  threadId: string,
  postId: string,
  context: Pick<ReadContext, 'deadline'> & { purpose?: 'reply-activity' },
  revisionId?: string,
): Promise<boolean> {
  try {
    const observe = () =>
      snapshot(dependencies, threadId, context, async (client) => {
        const value = await chain(client, threadId, postId, revisionId);
        if (
          value?.thread.interactive_pilot &&
          !(await interactivePostNoticeAdmission(client, accountId, accessClock(dependencies.access)()))
        )
          return null;
        return value;
      });
    const observed = await observe();
    const initial = observed.value;
    if (!initial || initial.thread.visibility === 'draft' || initial.revision?.revision_restriction === 'hard')
      return false;
    if (revisionId && initial.revision?.availability !== 'available') return false;
    const realmId = publicationRealm(initial.thread);
    if (realmId === undefined) return false;
    const post = initial.posts[0];
    const check = async (row: Row) => {
      const placeholder =
        context.purpose === 'reply-activity' && !!post?.head_id && isErasedReplyAncestor(initial.thread, post, row);
      const decisions = await accountStandingCheck(dependencies.access, {
        accountId,
        action: `${row.kind}:read`,
        target: readResource(
          row,
          observed,
          placeholder,
          placeholder,
          false,
          undefined,
          row === post && initial.revision?.revision_restriction === 'public',
        ),
        context: { pool: dependencies.pool, deadline: context.deadline },
      });
      return decisions[row.id] === true;
    };
    const checkRealm = async () =>
      (!realmId || (await realmReadableByAccount(dependencies, accountId, realmId, context))) &&
      (!initial.thread.interactive_pilot ||
        (await interactivePostNoticeStanding(dependencies.access, dependencies.pool, accountId, context.deadline)));
    if (!(await checkRealm()) || !(await check(initial.thread))) return false;
    for (const row of initial.posts) if (!(await check(row))) return false;
    const current = await observe();
    if (fingerprint(initial) !== fingerprint(current.value)) return false;
    return checkRealm();
  } catch (error) {
    if (error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found'))
      return false;
    throw error;
  }
}

function exactBookRevisionGate(
  gate: RevisionDisclosureReaderGate,
  catalogueId: string,
  target: RevisionDisclosureTarget,
): boolean {
  const { membership, observation } = gate;
  return (
    bookGateIsValid(gate) &&
    membership.catalogueId === catalogueId &&
    observation.catalogue.catalogueId === catalogueId &&
    routeOf(membership.publicationId) === routeOf(catalogueId) &&
    routeOf(membership.occurrenceId) === routeOf(catalogueId) &&
    membership.sourceRevisionId === target.revisionId &&
    sameDisclosureTarget(observation.target, target)
  );
}

/** Native body disclosure for one internally selected Book occurrence. The
 * Book supplies its typed membership and Content rechecks issued consent,
 * source incarnation, container Access, Board and Realm on the exact read. */
export async function readBookScopedPost(
  dependencies: ContentReadDependencies,
  catalogueId: string,
  target: RevisionDisclosureTarget,
  gate: RevisionDisclosureReaderGate,
  context: ReadContext,
): Promise<Anchored<PostEntry | null>> {
  if (
    routeOf(target.threadId) === null ||
    routeOf(target.postId) !== routeOf(target.threadId) ||
    routeOf(target.revisionId) !== routeOf(target.threadId) ||
    !exactBookRevisionGate(gate, catalogueId, target)
  )
    return snapshot(dependencies, target.threadId, context, async () => null);
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        target.threadId,
        context,
        target.postId,
        target.revisionId,
        false,
        undefined,
        undefined,
        false,
        undefined,
        false,
        undefined,
        gate,
      )) as Anchored<PostEntry | null>,
  );
}

/** Metadata-only variant of the same Book-scoped source authority. */
export async function readBookScopedPostMetadata(
  dependencies: ContentReadDependencies,
  catalogueId: string,
  target: RevisionDisclosureTarget,
  gate: RevisionDisclosureReaderGate,
  context: ReadContext,
  retain?: RetainContentRead<NativePostMetadata>,
): Promise<Anchored<NativePostMetadata | null>> {
  if (
    routeOf(target.threadId) === null ||
    routeOf(target.postId) !== routeOf(target.threadId) ||
    routeOf(target.revisionId) !== routeOf(target.threadId) ||
    !exactBookRevisionGate(gate, catalogueId, target)
  )
    return snapshot(dependencies, target.threadId, context, async () => null);
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        target.threadId,
        context,
        target.postId,
        target.revisionId,
        false,
        undefined,
        undefined,
        false,
        undefined,
        'post',
        retain as unknown as RetainContentRead<NativeDisclosed> | undefined,
        gate,
      )) as Anchored<NativePostMetadata | null>,
  );
}

/** Exact private opening, after the Work reader admits placement and buyer.
 * The source guard is checked in the same snapshot as the bytes. Board,
 * Realm and resource Access still run through the ordinary disclosure path. */
export async function readProtectedWorkOpening(
  dependencies: ContentReadDependencies,
  source: ProtectedWorkSourceGuard,
  context: ReadContext & { actor: ProtectedWorkOpening['actor'] },
): Promise<PostEntry | null> {
  const { target } = source;
  const home = routeOf(target.threadId);
  if (home === null || routeOf(target.postId) !== home || routeOf(target.revisionId) !== home) return null;
  const disclosed = await withRealmDisclosureScope(() =>
    disclose(
      dependencies,
      target.threadId,
      context,
      target.postId,
      target.revisionId,
      false,
      undefined,
      undefined,
      false,
      undefined,
      false,
      undefined,
      { source, kind: 'protected-work', actor: context.actor },
    ),
  );
  const value = disclosed.value;
  if (
    disclosed.anchor.partition.writeState !== 'active' ||
    !value ||
    !('body' in value) ||
    value.availability !== 'available' ||
    value.id !== target.postId ||
    value.threadId !== target.threadId ||
    value.revisionId !== target.revisionId ||
    value.sha256 !== target.sha256
  )
    return null;
  return value;
}

export async function readPost(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  postId: PostId,
  context: ReadContext,
  revisionId?: RevisionId,
  retain?: RetainContentRead<PostEntry> | ExactBodyRead,
): Promise<Anchored<PostEntry | null>> {
  // Captured before the first await so the command-response binding survives
  // later deadline hops. Absent on every ordinary read.
  const replayedRevisionId = replayedRevision.getStore();
  if (
    route(postId) !== route(threadId) ||
    (revisionId && route(revisionId) !== route(threadId)) ||
    (replayedRevisionId !== undefined && route(replayedRevisionId) !== route(threadId))
  ) {
    return snapshot(dependencies, threadId, context, async () => null);
  }
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        threadId,
        context,
        postId,
        revisionId,
        false,
        replayedRevisionId,
        undefined,
        false,
        undefined,
        false,
        typeof retain === 'function' ? (retain as unknown as RetainContentRead<NativeDisclosed>) : retain,
      )) as Anchored<PostEntry | null>,
  );
}

/** Private inventory projection of ordinary source disclosure. This path never
 * requests revision bytes; account ownership does not replace container Access.
 */
export async function readOwnDraftMetadata(
  dependencies: ContentReadDependencies,
  threadId: string,
  postId: string,
  context: ReadContext,
  retain?: RetainContentRead<NativeDraftMetadata>,
): Promise<Anchored<NativeDraftMetadata | null>> {
  if (routeOf(threadId) === null || routeOf(postId) !== routeOf(threadId)) throw new ContentNotFoundError();
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        threadId,
        context,
        postId,
        undefined,
        false,
        undefined,
        undefined,
        false,
        undefined,
        'draft',
        retain as unknown as RetainContentRead<NativeDisclosed> | undefined,
      )) as Anchored<NativeDraftMetadata | null>,
  );
}

/** Exact Post metadata follows the same native chain and current Access checks as
 * ordinary reads, while keeping canonical revision bytes out of the selected row. */
export async function readPostMetadata(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  postId: PostId,
  context: ReadContext,
  revisionId?: RevisionId,
  retain?: RetainContentRead<NativePostMetadata>,
  subjectScope?: { subjectId: string; placeId: string },
): Promise<Anchored<NativePostMetadata | null>> {
  return readNativePostMetadata(dependencies, threadId, postId, context, revisionId, false, retain, subjectScope);
}

/** Current metadata under the same ancestry rules as the thread's reply list. */
export async function readThreadReplyMetadata(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  postId: PostId,
  context: ReadContext,
  retain?: RetainContentRead<NativePostMetadata>,
): Promise<Anchored<NativePostMetadata | null>> {
  return readNativePostMetadata(dependencies, threadId, postId, context, undefined, true, retain);
}

async function readNativePostMetadata(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  postId: PostId,
  context: ReadContext,
  revisionId: RevisionId | undefined,
  threadReference: boolean,
  retain?: RetainContentRead<NativePostMetadata>,
  subjectScope?: { subjectId: string; placeId: string },
): Promise<Anchored<NativePostMetadata | null>> {
  if (route(postId) !== route(threadId) || (revisionId !== undefined && route(revisionId) !== route(threadId)))
    return snapshot(dependencies, threadId, context, async () => null);
  return withRealmDisclosureScope(
    async () =>
      (await disclose(
        dependencies,
        threadId,
        context,
        postId,
        revisionId,
        false,
        undefined,
        subjectScope,
        threadReference,
        undefined,
        'post',
        retain as unknown as RetainContentRead<NativeDisclosed> | undefined,
      )) as Anchored<NativePostMetadata | null>,
  );
}

/** Retain the exact discussion and the candidate's complete read chain for one answer decision. */
export async function prepareDiscussionAnswerChange(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>,
  actor: Extract<Actor, { kind: 'account' }>,
  placeId: string,
  threadId: string,
  answer: Readonly<{ postId: string; revisionId: string }> | null,
  deadline: number,
  attempt?: CommandAttempt,
) {
  const context = { actor, deadline };
  const baseContext = { pool: dependencies.pool, deadline };
  const accessContext = attempt ? commandAccessContext(baseContext, attempt) : baseContext;
  const observed = await snapshot(dependencies, threadId, context, async (client) => {
    const thread = await point(client, 'thread', threadId);
    if (thread?.thread_kind !== 'discussion' || thread.publication_place_id !== placeId || !thread.first_post_id)
      return null;
    const opening = await chain(client, threadId, thread.first_post_id);
    const reply =
      answer && answer.postId !== thread.first_post_id
        ? await chain(client, threadId, answer.postId, answer.revisionId)
        : null;
    return { opening, reply };
  });
  const opening = observed.value?.opening;
  const first = opening?.posts[0];
  if (!opening || !first) throw new ContentNotFoundError();
  const pilot = opening.thread.interactive_pilot
    ? await prepareThreadReadDecisions(dependencies.access, {
        actor,
        context: accessContext,
        actions: new Set(['post:read']),
        ...(attempt && { time: attempt.time }),
      })
    : null;
  const realmId = publicationRealm(opening.thread);
  if (realmId === undefined) throw new ContentNotFoundError();
  async function prepareChain(value: Chain | null, selectedReply: boolean) {
    const revision = value?.revision;
    if (!value || revision?.availability !== 'available' || revision.revision_restriction === 'hard') return null;
    const rows = [value.thread, ...value.posts];
    if (
      !rows.every((row) => ['published', 'protected'].includes(row.visibility) && admissible(row, actor, false)) ||
      (selectedReply && value.posts[0]?.head_id !== revision.id)
    )
      return null;
    const expected = fingerprint(value);
    const checks = await Promise.all(
      rows.map((row) =>
        accessCheck(
          dependencies.access,
          actor,
          `${row.kind}:read`,
          readResource(
            row,
            observed,
            false,
            false,
            false,
            undefined,
            row === value.posts[0] && revision.revision_restriction === 'public',
          ),
          accessContext,
        ),
      ),
    );
    return async (client: AccessClient, time?: AuthoritativeTime) => {
      const current = await chain(client, threadId, value.posts[0]?.id, selectedReply ? revision.id : undefined);
      if (fingerprint(current) !== expected) return false;
      for (const check of checks) if (!(await check(client, time))) return false;
      return true;
    };
  }

  const openingCheck = await prepareChain(opening, false);
  if (!openingCheck) throw new ContentNotFoundError();
  const realm = realmId ? { route: route(realmId), id: realmId } : null;
  const realmCheck = realm
    ? await accessCheck(
        dependencies.access,
        actor,
        'realm:read',
        { ...realm, eligibility: realmReadEligibility(realm) },
        accessContext,
      )
    : null;
  const author =
    opening.thread.author_id === actor.accountId && first.author_id === actor.accountId
      ? await accessCheck(
          dependencies.access,
          actor,
          'post:revise',
          { route: route(first.id), id: first.id },
          accessContext,
        )
      : null;
  const moderator = await accessCheck(
    dependencies.access,
    actor,
    'moderation:takedown',
    realm ?? { route: 0, id: GLOBAL_CONTEXT },
    accessContext,
  );
  const replyCheck = await prepareChain(observed.value?.reply ?? null, true);
  return {
    async readCurrent(client: AccessClient, time?: AuthoritativeTime) {
      const threadHome = await readPartition(client, observed.anchor.partition.partitionNo);
      const sameHome = (current: Partition | null, initial: Partition) =>
        current !== null &&
        current.node === initial.node &&
        current.epoch === initial.epoch &&
        current.writeState === initial.writeState;
      return (
        sameHome(threadHome, observed.anchor.partition) &&
        (!pilot || (await pilot.allowsPilot(client, actor))) &&
        (!realmCheck || (await allowRealmRead(realmCheck, client, time))) &&
        (await openingCheck(client, time))
      );
    },
    async mayChange(client: AccessClient, time?: AuthoritativeTime) {
      return Boolean(author && (await author(client, time))) || (await moderator(client, time));
    },
    replyCheck,
  };
}

// The timed profile expires anonymous cursors too. Raw boundaries may identify concealed posts.
const threadPostsProfile = { profile: 'search' } as const;

export function encodeThreadPostsCursor(
  dependencies: Pick<ContentReadDependencies, 'tokens' | 'clock'>,
  binding: ListCursorBinding,
  epoch: number,
  key: Key,
) {
  return encodeListCursor(
    dependencies.tokens,
    binding,
    { epoch, after: [key.at, key.id] },
    dependencies.clock(),
    threadPostsProfile,
  );
}

export function threadPostsCursorBinding(threadId: string, actor: Actor, sort?: 'new'): ListCursorBinding {
  return {
    route: 'content.posts',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: {
      threadId,
      ...(sort ? { sort } : {}),
      postId: null,
      client: actor.kind === 'account' ? actor.clientId : null,
      authnEpoch: actor.kind === 'account' ? actor.authnEpoch : null,
    },
  };
}

type PublishedPostChain = { thread: Row; posts: Row[]; revision: Row };

async function discussionRows(client: AccessClient, threadId: string, selection: number | readonly string[]) {
  const input = {
    route: route(threadId),
    thread_id: threadId,
    first_limit: typeof selection === 'number' ? selection : 0,
    post_ids: typeof selection === 'number' ? [] : selection,
  };
  const values = discussionHeads.params.map((name) => input[name as keyof typeof input]);
  const { rows } = await client.query<Row & { raw_keys: Key[] | null }>({
    name: 'content_reading_discussion_heads_v2',
    text: discussionHeads.sql,
    values,
  });
  return rows;
}

/**
 * Reading pages contain the opening and up to twenty replies. Follow each
 * distinct parent once per depth. Missing, protected or moderated paths retain
 * the point reader's explicit-grant, placeholder and erasure handling.
 */
async function publishedPostChains(
  client: AccessClient,
  threadId: string,
  ids: readonly string[],
  together: boolean | readonly Row[] = false,
  closedSet = false,
): Promise<Map<string, PublishedPostChain>> {
  const result = new Map<string, PublishedPostChain>();
  if (!ids.length || ids.length > publishedPageLimit) return result;
  const window = together === true ? await discussionRows(client, threadId, ids) : together || undefined;
  const thread = window
    ? window.find((row) => row.kind === 'thread' && row.id === threadId)
    : (await batchRows(client, 'thread', [batchKey(threadId)]))[0];
  if (
    !thread ||
    thread.thread_kind !== 'discussion' ||
    thread.visibility !== 'published' ||
    thread.availability !== 'available'
  )
    return result;
  const posts = new Map<string, Row>();
  let frontier = [...ids];
  for (let depth = 0; frontier.length && depth < 33; depth++) {
    if ((closedSet && depth > 0) || posts.size + frontier.length > 100) return result;
    const rows =
      depth === 0 && window
        ? window.filter((row) => row.kind === 'post')
        : await batchRows(
            client,
            'post',
            frontier.map((id) => batchKey(id, threadId)),
          );
    const parents = new Set<string>();
    for (const row of rows) {
      if (
        row.thread_id !== threadId ||
        row.visibility !== 'published' ||
        row.availability !== 'available' ||
        !row.head_id ||
        routeOf(row.head_id) !== routeOf(threadId) ||
        row.revision_restriction !== null
      )
        continue;
      posts.set(row.id, row);
      if (row.parent_id && routeOf(row.parent_id) === routeOf(threadId)) parents.add(row.parent_id);
    }
    frontier = [...parents].filter((parent) => !posts.has(parent));
  }
  const heads = window
    ? window.filter((row) => row.kind === 'revision')
    : await batchRows(
        client,
        'revision',
        ids.flatMap((id) => {
          const head = posts.get(id)?.head_id;
          return head ? [batchKey(head, threadId)] : [];
        }),
      );
  const revisions = new Map(heads.map((row) => [row.id, row]));
  for (const id of ids) {
    const entry = posts.get(id);
    const revision = entry?.head_id ? revisions.get(entry.head_id) : undefined;
    if (
      !entry ||
      !revision ||
      revision.parent_id !== id ||
      revision.thread_id !== threadId ||
      revision.availability !== 'available' ||
      revision.revision_restriction !== null
    )
      continue;
    const path = [entry];
    const visited = new Set([id]);
    let parent = entry.parent_id;
    while (parent && path.length < 33 && !visited.has(parent)) {
      const row = posts.get(parent);
      if (!row) break;
      path.push(row);
      visited.add(parent);
      parent = row.parent_id;
    }
    if (!parent) result.set(id, { thread, posts: path, revision });
  }
  return result;
}

/**
 * The action reader holds its own snapshot and supplies only requested IDs and
 * revisions. Reopen every current path there. Off-page ancestors, changes and
 * incomplete sets retain the ordinary resource owner's independent traversal.
 */
export async function discussionActionWindow(
  client: AccessClient,
  threadId: string,
  entries: readonly { id: string; sourceRevisionId?: string }[],
) {
  const ids = entries.map(({ id }) => id);
  if (ids.length !== publishedPageLimit || ids.some((id) => id === threadId || routeOf(id) !== routeOf(threadId)))
    return;
  const chains = await publishedPostChains(client, threadId, ids, true, true);
  const opening = chains.get(ids[0]!);
  if (
    !opening ||
    opening.thread.first_post_id !== ids[0] ||
    !opening.thread.publication_place_id ||
    opening.posts.length !== 1 ||
    chains.size !== ids.length ||
    entries.some(({ id, sourceRevisionId }) => !sourceRevisionId || chains.get(id)?.revision.id !== sourceRevisionId)
  )
    return;
  const place = opening.thread.publication_place_id;
  return [threadId, ...ids].map((id) => ({
    id,
    publication_place_id: place,
    thread_id: threadId,
    thread_visibility: opening.thread.visibility,
    interactive_pilot: opening.thread.interactive_pilot === true,
    state: null,
    subject_id: null,
    creator_id: null,
    posts: (id === threadId ? opening : chains.get(id)!).posts.map((post, index) => ({
      id: post.id,
      public: post.visibility === 'published',
      selected: index === 0,
    })),
  }));
}

/** A purchase can add a grant, but cannot override a denial. Every Post in
 * these reopened chains already supplies the public floor. Keep the actual
 * viewer, including all identity and group denials, in the page formula. */
async function authorizePublishedPosts(
  client: AccessClient,
  actor: Actor,
  decisions: ReadDecisions,
  chains: readonly PublishedPostChain[],
  time?: AuthoritativeTime,
): Promise<PublishedPostChain[]> {
  if (!chains.length) return [];
  const posts = new Map<string, Row>();
  for (const chain of chains) for (const row of chain.posts) posts.set(row.id, row);
  const eligible = new Map(
    [...posts].map(([id, row]) => [id, contentFloor(row, false, false, false, row.revision_restriction)]),
  );
  const current = await decisions.decide(
    client,
    {
      action: 'post:read',
      resourceType: 'content.post',
      ids: [...posts.keys()],
      eligibility: async (_client, ids) => Object.fromEntries(ids.map((id) => [id, eligible.get(id) === true])),
    },
    time,
  );
  const permitted = new Set(
    [...posts].filter(([id, row]) => decisionAllowed(row, current[id], actor, false)).map(([id]) => id),
  );
  return chains.filter((chain) => chain.posts.every((row) => permitted.has(row.id)));
}

/** Keep the buyer reader's independent account and home checks even when
 * the discussion needs no Commerce grant. Release before opening the Thread
 * snapshot and repeat for every new disclosure, including the final one. */
async function requirePublishedPageViewer(
  dependencies: ContentReadDependencies,
  actor: Extract<Actor, { kind: 'account' }>,
  deadline: number,
  time: AuthoritativeTime,
) {
  const accountRoute = route(actor.accountId);
  const { value: account, anchor } = await snapshot(dependencies, actor.accountId, { deadline }, (client) =>
    readAccount(client, accountRoute, actor.accountId),
  );
  if (anchor.partition.writeState !== 'active') throw new ProblemError('partition_unavailable');
  if (
    !account ||
    account.accountId !== actor.accountId ||
    account.route !== accountRoute ||
    account.kind !== 'actor' ||
    account.state !== 'active' ||
    account.fenced ||
    !Number.isSafeInteger(actor.authnEpoch) ||
    account.minimumAuthnEpoch < 1n ||
    account.minimumAuthnEpoch > BigInt(actor.authnEpoch) ||
    typeof account.createdAt !== 'number' ||
    !Number.isFinite(account.createdAt) ||
    account.createdAt > Date.parse(authoritativeTimeValue(time))
  )
    throw new ProblemError('dependency_unavailable');
}

/** Each pass through one exact, published discussion prepares fresh evidence.
 * Outside the mounted public-floor path, selected buyer benefits and ordinary
 * ancestor checks stay separate, even when the ancestor is also selected. */
async function publishedPostPage(
  dependencies: ContentReadDependencies,
  context: RealmSubjectReadContext,
  threadId: string,
  keys: readonly Key[],
  owner: 'reading-page' | 'list',
  opening?: OpeningEntry['source'],
  captured?: Anchored<Map<string, PublishedPostChain>>,
) {
  if (keys.length < 2 || keys.length > publishedPageLimit || context.work) return null;
  const ids = keys.map(({ id }) => id);
  const observed =
    captured ??
    (await snapshot(dependencies, threadId, context, (client) => publishedPostChains(client, threadId, ids)));
  const source = observed.value;
  if (source.size !== ids.length) return null;
  const witnesses = new Map(ids.map((id) => [id, fingerprint(source.get(id)!)!]));
  const thread = source.get(ids[0]!)!.thread;
  const publication = await observeThreadPublication(dependencies, thread, context);
  if (!publication) return null;
  // The ordinary Thread check can close this exact interval when the original
  // opening is also one of its unrestricted Posts. The publication place is
  // part of the fingerprint. A move on either home requires the ordinary close.
  const sameOpening =
    opening &&
    observed.anchor.epoch === opening.epoch &&
    publication.anchors[0]?.epoch === opening.realmEpoch &&
    ids[0] === thread.first_post_id &&
    witnesses.get(ids[0]!) === opening.witness;
  let closingAnchor: AnchoredPosition | undefined;
  if (
    'authorRealmId' in context &&
    context.authorRealmId !== undefined &&
    context.authorRealmId !== publication.realmId
  )
    return null;
  const read = (selected: readonly string[], initial: boolean): Promise<PostEntry[]> =>
    realmDisclosure.run({}, async () => {
      if (!selected.length) return [];
      const base = { pool: dependencies.pool, deadline: context.deadline };
      const time =
        context.actor.kind === 'account'
          ? await measureHistory('access_time', () => readNativeAccessTime(base, dependencies.clock))
          : undefined;
      try {
        const access = time ? { ...base, time } : base;
        const evidence = { observed, publication };
        const prepareCheck = (row: Row, benefit?: ContentPostBenefit) =>
          prepare(
            dependencies,
            row,
            context,
            evidence,
            false,
            false,
            undefined,
            false,
            access,
            undefined,
            false,
            benefit,
          );
        // All paths share this exact thread. Its ordinary point check also
        // verifies the Realm association and access inside the source snapshot.
        const root = await prepareCheck(thread);
        const realm = currentRealmDisclosureScope();
        const pageDecisions =
          dependencies.access.prepareReadDecisions &&
          (context.actor.kind === 'anonymous' ||
            (owner === 'reading-page' &&
              readingPagePlans.getStore() &&
              context.actor.requestedBy === null &&
              realm &&
              realm.realmId === publication.realmId &&
              (realm.realmId === null || realm.realmEvidencePrepared)))
            ? await prepareReadDecisions(dependencies.access, {
                actor: context.actor,
                actions: new Set(['post:read']),
                context: access,
                ...(time ? { time } : {}),
              })
            : null;
        const targets = new Map<string, AccessCheck>();
        const parents = new Map<string, AccessCheck>();
        if (
          !pageDecisions &&
          time &&
          context.actor.kind === 'account' &&
          context.actor.requestedBy === null &&
          (realm?.realmId === null || realm?.realmEvidencePrepared) &&
          selected.length > 1 &&
          selected.every((id) => source.get(id)!.posts.length === 1)
        ) {
          const siblings = () =>
            prepareSiblingPosts(dependencies.pool, context.deadline, selected, (id) =>
              prepareCheck(source.get(id)!.posts[0]!, contentPostBenefitForPost(id)),
            );
          const checks =
            readingPagePlans.getStore() && !context.work
              ? await withPostListingBuyerPlan(time, siblings)
              : await siblings();
          for (const [index, id] of selected.entries()) targets.set(id, checks[index]!);
        } else if (!pageDecisions) {
          for (const id of selected) {
            const { posts } = source.get(id)!;
            targets.set(id, await prepareCheck(posts[0]!, time ? contentPostBenefitForPost(id) : undefined));
            for (const parent of posts.slice(1))
              if (!parents.has(parent.id)) parents.set(parent.id, await prepareCheck(parent));
          }
        }
        if (initial && dependencies.disclosureBarrier)
          for (const postId of selected) await dependencies.disclosureBarrier({ threadId, postId });
        if (pageDecisions && time && context.actor.kind === 'account')
          await requirePublishedPageViewer(dependencies, context.actor, context.deadline, time);
        const current = await snapshot(dependencies, threadId, context, async (client) => {
          const reopened = await publishedPostChains(client, threadId, selected, captured !== undefined);
          const chains = selected.flatMap((id) => {
            const chain = reopened.get(id);
            return chain && fingerprint(chain) === witnesses.get(id) ? [chain] : [];
          });
          const evaluate = (check: AccessCheck) => measureHistory('access_check', () => check(client, time));
          const closeTogether = initial && sameOpening && pageDecisions && chains.length === ids.length;
          if (!chains.length || (!closeTogether && !(await evaluate(root)))) return [];
          const passed = pageDecisions
            ? await authorizePublishedPosts(client, context.actor, pageDecisions, chains, time)
            : [];
          // Check the Thread and containing Realm after the Post set, before
          // loading any document. A partial interval cannot supply this close.
          if (closeTogether) {
            const check = () => evaluate(root);
            if (!(await withOrdinaryRows(client, context.actor, evidence, thread, chains[0]!.thread, check))) return [];
          }
          if (!pageDecisions) {
            const checkPosts = async () => {
              const allowed = new Map<string, boolean>();
              for (const chain of chains) {
                if (!(await evaluate(targets.get(chain.posts[0]!.id)!))) continue;
                let eligible = true;
                for (const parent of chain.posts.slice(1)) {
                  if (!allowed.has(parent.id)) allowed.set(parent.id, await evaluate(parents.get(parent.id)!));
                  if (!allowed.get(parent.id)) {
                    eligible = false;
                    break;
                  }
                }
                if (eligible) passed.push(chain);
              }
            };
            if (!time) await checkPosts();
            else
              await withDeadlineClientOrigin(client, async (owns) => {
                // Only complete, fingerprint-matched chains from this snapshot
                // participate. The buyer and ordinary parent checks stay distinct.
                const rows = new Map<Row, Row>();
                for (const { posts } of chains) {
                  const original = source.get(posts[0]!.id)!.posts;
                  for (const [index, row] of posts.entries()) rows.set(original[index]!, row);
                }
                currentDiscussionRows.set(evidence, { kind: 'buyer', actor: context.actor, time, owns, rows });
                try {
                  await checkPosts();
                } finally {
                  currentDiscussionRows.delete(evidence);
                }
              });
          }
          // The second signed pass still decides the entire set, including
          // ancestors. Only revisions without a matching document need bytes.
          const documents = passed.map((chain) =>
            initial && pageDecisions && passed.length === ids.length
              ? readingDocument(context, chain, observed.anchor.epoch, witnesses.get(chain.posts[0]!.id)!)
              : undefined,
          );
          const rows = await batchRows(
            client,
            'revision',
            passed.flatMap(({ revision }, i) => (documents[i]?.body ? [] : [batchKey(revision.id, threadId)])),
            true,
          );
          const bodies = new Map(rows.map((row) => [row.id, row]));
          const result: PostEntry[] = [];
          for (const [i, { posts, revision }] of passed.entries()) {
            const document = documents[i];
            const body = document?.body ? revision : bodies.get(revision.id);
            if (!body || signature(body) !== signature(revision)) continue;
            const entry = itemView(thread, posts[0]!, body, false, false, document);
            if (entry) result.push(entry);
          }
          return result;
        });
        if (current.anchor.epoch !== observed.anchor.epoch || !current.value.length || !(await publication.recheck()))
          return [];
        if (initial && sameOpening && pageDecisions && current.value.length === ids.length)
          closingAnchor = current.anchor;
        const result: PostEntry[] = [];
        for (const entry of current.value) {
          const currentEntry = await readableCitation(dependencies, context, entry);
          contentSourceWitnesses.set(currentEntry, witnesses.get(entry.id)!);
          result.push(currentEntry);
        }
        return result;
      } finally {
        if (time) releaseOperationalTime(time);
      }
    });
  const entries = await read(ids, true);
  const retained = entries.map(({ id }) => id);
  return { entries, closingAnchor, finish: () => read(retained, false) };
}

type PostPageEnrichment = (entries: readonly PostEntry[]) => Promise<void>;

/** The enclosing reading page and its exact raw interval can use one
 * authorized root. Only a closure bound to this actor, thread and cursor
 * can reopen the selected Posts and finish that root after enrichment. */
export async function prepareThreadPostPage(
  dependencies: ContentReadDependencies,
  threadId: string,
  context: ReadContext,
  cursor: string | undefined,
  limit: number,
  sort?: 'new',
) {
  // Only the two selections made by this composer receive this exact context.
  const plan = readingPagePlans.getStore();
  if (plan && context.actor.kind === 'account' && context.actor.requestedBy === null) plan.context ??= context;
  return preparePostSelection(dependencies, threadId, context, cursor, limit, 'reading-page', sort);
}

async function preparePostSelection(
  dependencies: ContentReadDependencies,
  threadId: string,
  context: ReadContext,
  cursor: string | undefined,
  limit: number,
  owner: 'reading-page' | 'list',
  sort?: 'new',
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Page limit must be 1 to 100');
  let finishRoot!: Parameters<RetainContentRead<ThreadView>>[0];
  const openingEntry: OpeningEntry = { owner };
  const observed = await observeThreadRoot(
    dependencies,
    threadId,
    context,
    (finish) => {
      finishRoot = finish;
    },
    !sort && cursor === undefined ? openingEntry : undefined,
  );
  if (!observed.value) throw new ContentNotFoundError();
  const root = { value: observed.value, anchor: observed.anchor };
  return {
    ...root,
    posts: async (beforeFinal?: PostPageEnrichment) => {
      if (openingEntry.admit) await openingEntry.admit();
      return withPostListing(dependencies.pool, () =>
        list(dependencies, threadId, context, cursor, limit, root, finishRoot, owner, beforeFinal, openingEntry, sort),
      );
    },
  };
}

async function list(
  dependencies: ContentReadDependencies,
  threadId: string,
  context: ReadContext,
  cursor: string | undefined,
  limit: number,
  root: Anchored<ThreadView>,
  finishRoot: Parameters<RetainContentRead<ThreadView>>[0],
  owner: 'reading-page' | 'list',
  beforeFinal?: PostPageEnrichment,
  openingEntry?: OpeningEntry,
  sort?: 'new',
): Promise<Page<PostEntry>> {
  const readOpening = openingEntry?.read;
  const clock = dependencies.clock;
  const binding = threadPostsCursorBinding(threadId, context.actor, sort);
  let after: Key | null = null;
  if (cursor !== undefined) {
    const decoded = await decodeListCursor(dependencies.tokens, binding, cursor, clock(), threadPostsProfile);
    if (
      !decoded.ok ||
      decoded.epoch !== root.anchor.epoch ||
      decoded.after.length !== 2 ||
      typeof decoded.after[0] !== 'string' ||
      typeof decoded.after[1] !== 'string'
    )
      throw new InvalidThreadPostCursorError();
    after = { at: decoded.after[0], id: decoded.after[1] };
  }
  const start = after;
  const entries: PostEntry[] = [];
  const finishEntries: (() => Promise<readonly PostEntry[]>)[] = [];
  let completeWindow: readonly PostEntry[] | undefined;
  let completeAnchor: AnchoredPosition | undefined;
  let closeOpening: OpeningEntry['read'];
  const selectedKeys: Key[] = [];
  let scanned = 0;
  let more = false;
  const publishedDiscussion =
    root.value.kind === 'discussion' &&
    root.value.visibility === 'published' &&
    root.value.availability === 'available';
  const capture = publishedDiscussion && owner === 'reading-page' && readingPagePlans.getStore()?.context === context;
  while (scanned < 200 && entries.length < limit) {
    const remaining = Math.min(limit - entries.length, 200 - scanned);
    // Keep the seek and its exact initial heads on one Thread snapshot.
    // Preparation still releases this connection before any foreign work.
    const selected = await snapshot(dependencies, threadId, context, async (client) => {
      if (capture && !after && openingEntry?.source && remaining >= 2 && remaining <= publishedPageLimit) {
        const rows = await discussionRows(client, threadId, remaining);
        const raw = rows.find((row) => row.kind === 'thread' && row.id === threadId)?.raw_keys;
        if (raw) {
          const candidates = raw.slice(0, remaining);
          const nextKey = raw.length > remaining ? candidates.at(-1)! : null;
          const chains =
            candidates.length >= 2
              ? await publishedPostChains(
                  client,
                  threadId,
                  candidates.map(({ id }) => id),
                  rows,
                )
              : undefined;
          return { candidates, nextKey, chains };
        }
      }
      const page = await pagePostCandidates(client, {
        threadId,
        after,
        limit: remaining,
        ...(sort ? { newestExcluding: root.value.firstPost.id } : {}),
      });
      const keys = page.candidates;
      const chains =
        capture && keys.length >= 2 && keys.length <= publishedPageLimit
          ? await publishedPostChains(
              client,
              threadId,
              keys.map(({ id }) => id),
              true,
            )
          : undefined;
      return { ...page, chains };
    });
    more = selected.value.nextKey !== null;
    const keys = selected.value.candidates;
    if (
      readOpening &&
      !after &&
      !more &&
      keys.length === 1 &&
      keys[0]!.id === root.value.firstPost.id &&
      selected.anchor.epoch === root.anchor.epoch
    ) {
      // Reopen the exact source on either side of private state and totals.
      // If the selected proof denies, the ordinary root still closes below.
      const opening = await readOpening(true);
      after = keys[0]!;
      selectedKeys.push(after);
      if (opening.value) {
        entries.push(opening.value);
        closeOpening = readOpening;
      }
      break;
    }
    const batch = publishedDiscussion
      ? await publishedPostPage(
          dependencies,
          context,
          threadId,
          keys,
          owner,
          !after && !beforeFinal && (!more || keys.length === limit) ? openingEntry?.source : undefined,
          selected.value.chains ? { value: selected.value.chains, anchor: selected.anchor } : undefined,
        )
      : null;
    if (batch) {
      selectedKeys.push(...keys);
      after = keys.at(-1)!;
      scanned += keys.length;
      entries.push(...batch.entries);
      // One complete published interval has no later candidates, enrichment
      // or external citation reads. The composer independently selects and
      // discloses every target after its personal, media and activity reads.
      if (
        owner === 'reading-page' &&
        readingPagePlans.getStore() &&
        !beforeFinal &&
        !dependencies.pageDisclosureBarrier &&
        (context.actor.kind === 'anonymous' || context.actor.requestedBy === null) &&
        scanned === keys.length &&
        (!more || scanned === limit) &&
        batch.entries.length === keys.length &&
        batch.entries.every(
          (entry, i) =>
            entry.id === keys[i]!.id &&
            entry.availability === 'available' &&
            readCitationDisclosure(entry) === 'absent',
        )
      ) {
        completeWindow = batch.entries;
        completeAnchor = batch.closingAnchor;
        break;
      }
      finishEntries.push(batch.finish);
      if (!more) break;
      continue;
    }
    for (const key of keys) {
      after = key;
      scanned++;
      selectedKeys.push(key);
      let finishEntry!: Parameters<RetainContentRead<PostEntry>>[0];
      const retainEntry: RetainContentRead<PostEntry> = (finish) => {
        finishEntry = finish;
      };
      const result = await withRealmDisclosureScope(
        async () =>
          (await disclose(
            dependencies,
            threadId,
            context,
            key.id,
            undefined,
            false,
            undefined,
            undefined,
            true,
            undefined,
            false,
            retainEntry as unknown as RetainContentRead<NativeDisclosed>,
          )) as Anchored<PostEntry | null>,
      );
      if (!result.value) continue;
      entries.push(result.value);
      finishEntries.push(async () => {
        const current = await finishEntry();
        return current.value ? [current.value] : [];
      });
    }
    if (!more) break;
  }
  // Later reads (reaction totals) run before the root's final disclosure, so a Board takedown or revoked
  // read grant committed in that window is still observed by the last check. Concealed and missing roots share absence.
  await beforeFinal?.(entries);
  await dependencies.pageDisclosureBarrier?.({ boardId: root.value.boardId, threadId });
  const currentEntries: PostEntry[] = completeWindow ? [...completeWindow] : [];
  for (const finish of finishEntries) currentEntries.push(...(await finish()));
  let anchor: AnchoredPosition;
  if (completeAnchor) {
    anchor = completeAnchor;
  } else if (closeOpening) {
    // Also closes the ordinary root. Losing it conceals the entire page.
    const final = await closeOpening(false);
    if (final.value) currentEntries.push(final.value);
    anchor = final.anchor;
  } else {
    const final = await finishRoot();
    if (!final.value) throw new ContentNotFoundError();
    anchor = final.anchor;
  }
  const page: Page<PostEntry> = {
    entries: currentEntries,
    anchor,
    nextCursor: more && after ? await encodeThreadPostsCursor(dependencies, binding, anchor.epoch, after) : null,
  };
  // Lookahead is outside (start, after]. The composer checks cursor presence
  // separately and can accept a new continuation only beyond a full opening.
  const fullOpening =
    owner === 'reading-page' &&
    cursor === undefined &&
    context.actor.kind === 'account' &&
    context.actor.requestedBy === null &&
    root.value.kind === 'discussion' &&
    root.value.visibility === 'published' &&
    root.value.availability === 'available' &&
    selectedKeys.length === limit &&
    selectedKeys[0]?.id === root.value.firstPost.id &&
    currentEntries.length === limit &&
    currentEntries.every(
      (entry, i) =>
        entry.id === selectedKeys[i]!.id && entry.availability === 'available' && entry.visibility === 'published',
    );
  threadPostSelectionWitnesses.set(page, {
    interval: JSON.stringify([root.anchor.epoch, anchor.epoch, start, selectedKeys, after]),
    fullOpening,
  });
  return page;
}

/** `beforeFinal` receives the disclosed entries and runs once, before the thread's final disclosure. */
export async function listThreadPosts(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  context: ReadContext,
  cursor?: string,
  limit = 100,
  beforeFinal?: (entries: readonly PostEntry[]) => Promise<void>,
): Promise<Page<PostEntry>> {
  const selected = await preparePostSelection(dependencies, threadId, context, cursor, limit, 'list');
  return selected.posts(beforeFinal);
}
export async function listPostRevisions(
  dependencies: ContentReadDependencies,
  threadId: ThreadId,
  postId: PostId,
  context: ReadContext,
  cursor?: string,
  limit = 100,
  { limitBodyBytes = false } = {},
): Promise<NativePostRevisionPage> {
  if (routeOf(threadId) === null || routeOf(postId) !== routeOf(threadId)) throw new ContentNotFoundError();
  const observe = async (revisionId?: string): Promise<HistoryPostObservation> => {
    if (revisionId !== undefined && routeOf(revisionId) !== routeOf(postId)) throw new ContentNotFoundError();
    let current: HistoryPostObservation['current'] | undefined;
    let bodyBytes: number | undefined;
    const initial = await withRealmDisclosureScope(
      async () =>
        (await disclose(
          dependencies,
          threadId,
          context,
          postId,
          revisionId,
          false,
          undefined,
          undefined,
          false,
          undefined,
          false,
          (read) => {
            current = read as HistoryPostObservation['current'];
          },
          undefined,
          limitBodyBytes && revisionId !== undefined ? (bytes) => (bodyBytes = bytes) : undefined,
        )) as Anchored<PostEntry | null>,
    );
    return {
      initial,
      current: current ?? (async () => ({ ...initial, value: null })),
      ...(initial.value?.availability === 'available' && bodyBytes !== undefined ? { bodyBytes } : {}),
    };
  };
  return readNativePostRevisionPage(
    {
      tokens: dependencies.tokens,
      now: () => dependencies.clock().getTime(),
      observe,
      select: (after, selectedLimit) =>
        measureHistory('revision_candidates', () =>
          snapshot(dependencies, threadId, context, (client) =>
            pageRevisionCandidates(client, { postId, after, limit: selectedLimit }),
          ),
        ),
      unavailable: () => {
        throw new ContentNotFoundError();
      },
    },
    { threadId, postId, context, ...(cursor !== undefined ? { cursor } : {}), limit, limitBodyBytes },
  );
}

export async function discloseThreads(
  dependencies: ContentReadDependencies,
  threadIds: readonly ThreadId[],
  context: ReadContext,
): Promise<readonly Anchored<ThreadView | null>[]> {
  return discloseThreadBatch(dependencies, threadIds, context);
}

async function discloseThreadBatch(
  dependencies: ContentReadDependencies,
  inputThreadIds: readonly ThreadId[],
  inputContext: ReadContext,
  inputSubjectScope?: { subjectId: string; placeId: string },
  snapshot?: { client: AccessClient; decisions: ThreadReadDecisions },
): Promise<readonly Anchored<ThreadView | null>[]> {
  if (inputThreadIds.length > 200) throw new RangeError('At most 200 disclosure candidates');
  const threadIds = [...inputThreadIds];
  const subjectScope = inputSubjectScope ? { ...inputSubjectScope } : undefined;
  const hint = subjectScope ? undefined : boardDisclosureHint.getStore();
  if (threadIds.length === 0 && !hint) return [];
  const context: ReadContext = { ...inputContext };
  const decisions = snapshot?.decisions ?? hint?.decisions ?? (await prepareBoardPageDecisions(dependencies, context));
  if (hint) {
    const disclosed = await discloseBoardPageThreads(
      dependencies,
      hint.boardId,
      hint.board,
      threadIds,
      hint.expectedRevisions ?? new Map(),
      context,
      decisions,
      hint.query ?? '',
    );
    hint.onFinal?.({ boardAnchor: disclosed.boardAnchor, parentAllowed: disclosed.parentAllowed });
    return disclosed.items;
  }

  return (await discloseSelectedThreads(dependencies, threadIds, context, decisions, subjectScope, snapshot?.client))
    .items;
}

/** Exact native rules reader. It shares the ordinary row, ancestry and Access
 * formula; the immutable requested revision never becomes the current head. */
export type ExactPublishedRulesAuthoringObservation =
  | Readonly<{
      state: 'available';
      rules: PresentedRules;
      title: string | null;
      authorId: string;
      threadId: string;
      boardId: string;
      boardTitle: string | null;
      mediaIds: readonly string[];
      currentRevision: boolean;
      revisionAction: 'allowed' | 'denied' | 'unavailable';
    }>
  | Readonly<{ state: 'erased' | 'concealed' }>;

export async function readExactPublishedRules(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  references: readonly (RulesReference & { realmId: string })[],
  context: ReadContext,
): Promise<ReadonlyMap<string, PresentedRules>> {
  return (await readExactPublishedRulesInternal(dependencies, references, context, false)).rules;
}

/** Authoring adds only current native header and body state to the existing exact reader.
 * Erasure is disclosed only when the same native post/thread read authority admits it. */
export async function readExactPublishedRulesForAuthoring(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  references: readonly (RulesReference & { realmId: string })[],
  context: ReadContext,
): Promise<ReadonlyMap<string, ExactPublishedRulesAuthoringObservation>> {
  return (await readExactPublishedRulesInternal(dependencies, references, context, true)).authoring;
}

type IntroductionReference = Readonly<{ subjectId: string; postId: string; revisionId: string; realmId?: never }>;
type PublicationReference =
  | IntroductionReference
  | Readonly<{ realmId: string; postId: string; revisionId: string; subjectId?: never }>;

function publicationKey(ref: PublicationReference) {
  return `${ref.realmId ?? ref.subjectId}/${ref.postId}/${ref.revisionId}`;
}

/** Rules and official introductions share exact Post, parent, revision and publication disclosure.
 * An introduction belongs to a Subject on the selected revision, independent of the publishing place.
 * Body bytes are read only for pins that survive both native observations. */
async function prepareExactPublishedPosts(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  refs: readonly PublicationReference[],
  inputContext: ReadContext,
  includeAuthoring: boolean,
  attempt?: CommandAttempt,
) {
  const context: ReadContext = { ...inputContext };
  const base = { pool: dependencies.pool, deadline: context.deadline };
  const prepared = await prepareReadDecisions(dependencies.access, {
    actor: context.actor,
    actions: new Set([
      'thread:read',
      'post:read',
      'board:read',
      'realm:read',
      ...(includeAuthoring ? ['post:revise'] : []),
    ]),
    context: attempt ? commandAccessContext(base, attempt) : base,
    ...(attempt && { time: attempt.time }),
  });
  const decisions: ReadDecisions = attempt
    ? { decide: (client, input) => prepared.decide(client, input, attempt.time) }
    : prepared;
  const ids = refs.flatMap((ref) => [ref.postId, ref.revisionId, ...(ref.realmId ? [ref.realmId] : [])]);
  return (initial?: ReadonlyMap<string, string>, includeIntroductions = false, snapshotClient?: AccessClient) => {
    const inspect = async (client: AccessClient, anchors: ReadonlyMap<number, Partition>) => {
      const posts = new Map<string, Row>();
      let pending = [...new Set(refs.map((ref) => ref.postId))];
      // Existing ordinary ancestry bound: selected post plus at most 32 parents.
      for (let depth = 0; pending.length && depth < 33; depth++) {
        const rows = await batchRows(
          client,
          'post',
          pending.map((id) => batchKey(id)),
        );
        for (const row of rows) posts.set(row.id, row);
        pending = [
          ...new Set(rows.flatMap((row) => (row.parent_id && !posts.has(row.parent_id) ? [row.parent_id] : []))),
        ];
      }
      // Rules and official introductions can be displayed outside the pilot audience.
      const threads = (
        await batchRows(
          client,
          'thread',
          [...new Set([...posts.values()].map((row) => row.thread_id!))].map((id) => batchKey(id)),
        )
      ).filter((thread) => !thread.interactive_pilot);
      const publication = await readThreadPublicationBatch(client, decisions, context.actor, threads, anchors);
      const { realms, extraPartitions } = publication;
      const revisions = await batchRows(
        client,
        'revision',
        [...new Set(refs.map((ref) => ref.revisionId))].map((id) => batchKey(id)),
      );
      const permitted = new Map<string, boolean>();
      const explicitPostRead = new Map<string, boolean>();
      const tombstonePermitted = new Map<string, boolean>();
      for (const [kind, rows] of [
        ['thread', threads],
        ['post', [...posts.values()]],
      ] as const) {
        for (let start = 0; start < rows.length; start += 100) {
          const chunk = rows.slice(start, start + 100);
          const allowed = await decisions.decide(client, {
            action: `${kind}:read`,
            resourceType: `content.${kind}`,
            ids: chunk.map((row) => row.id),
            eligibility: async () =>
              Object.fromEntries(chunk.map((row) => [row.id, contentFloor(row, includeAuthoring, includeAuthoring)])),
          });
          for (const row of chunk) {
            permitted.set(
              row.id,
              row.availability === 'available' && decisionAllowed(row, allowed[row.id], context.actor, false),
            );
            if (kind === 'post') explicitPostRead.set(row.id, allowed[row.id]?.explicit === true);
            if (includeAuthoring)
              tombstonePermitted.set(row.id, decisionAllowed(row, allowed[row.id], context.actor, true));
          }
        }
      }
      const revisionAllowed = new Map<string, boolean>();
      if (includeAuthoring) {
        const selectedPosts = [...new Set(refs.map((ref) => ref.postId))]
          .map((id) => posts.get(id))
          .filter((row): row is Row => row !== undefined);
        for (let start = 0; start < selectedPosts.length; start += 100) {
          const chunk = selectedPosts.slice(start, start + 100);
          const allowed = await decisions.decide(client, {
            action: 'post:revise',
            resourceType: 'content.post',
            ids: chunk.map((row) => row.id),
            eligibility: async () => Object.fromEntries(chunk.map((row) => [row.id, contentFloor(row, false, false)])),
          });
          for (const row of chunk)
            revisionAllowed.set(
              row.id,
              row.availability === 'available' && decisionAllowed(row, allowed[row.id], context.actor, false),
            );
        }
      }
      const byThread = new Map(threads.map((row) => [row.id, row]));
      const byRevision = new Map(revisions.map((row) => [row.id, row]));
      const passed = new Map<string, string>();
      const authoring = new Map<
        string,
        Readonly<{
          state: 'available' | 'erased' | 'concealed';
          signature: string;
          title: string | null;
          authorId: string | null;
          threadId: string | null;
          boardId: string | null;
          boardTitle: string | null;
          mediaIds: readonly string[];
          currentRevision: boolean;
          revisionAllowed: boolean;
        }>
      >();
      for (const ref of refs) {
        const key = publicationKey(ref);
        const selected = posts.get(ref.postId);
        const revision = byRevision.get(ref.revisionId);
        const thread = selected && byThread.get(selected.thread_id!);
        const exactHardDenied = revision?.revision_restriction === 'hard';
        const exactPublicWithheld = revision?.revision_restriction === 'public';
        const exactPostAllowed =
          !!selected &&
          permitted.get(selected.id) === true &&
          !exactHardDenied &&
          (!exactPublicWithheld || explicitPostRead.get(selected.id) === true);
        let currentChain: Row[] = [];
        let completeChain = false;
        if (selected && thread) {
          const seen = new Set<string>();
          let post: Row | undefined = selected;
          while (post && currentChain.length < 33 && !seen.has(post.id)) {
            if (post.thread_id !== thread.id) break;
            seen.add(post.id);
            currentChain.push(post);
            if (post.parent_id === null) {
              completeChain = true;
              break;
            }
            post = posts.get(post.parent_id);
          }
        }
        const exactRelation = Boolean(
          selected &&
          selected.visibility === 'published' &&
          revision &&
          thread &&
          revision.parent_id === selected.id &&
          revision.thread_id === thread.id &&
          revision.board_id === thread.board_id &&
          route(ref.revisionId) === route(selected.id) &&
          (ref.subjectId !== undefined
            ? revision.subject_ids.includes(ref.subjectId)
            : publicationRealm(thread) === ref.realmId) &&
          publication.permits(thread),
        );
        if (includeAuthoring) {
          const readableTombstone = Boolean(
            exactPostAllowed &&
            exactRelation &&
            thread &&
            tombstonePermitted.get(thread.id) &&
            completeChain &&
            currentChain.every((post) => tombstonePermitted.get(post.id)),
          );
          const erased = Boolean(
            readableTombstone &&
            (thread?.availability === 'erased' ||
              revision?.availability === 'erased' ||
              currentChain.some((post) => post.availability === 'erased')),
          );
          const available = Boolean(
            exactRelation &&
            thread &&
            revision?.availability === 'available' &&
            permitted.get(thread.id) &&
            exactPostAllowed &&
            completeChain &&
            currentChain.every((post) => permitted.get(post.id)),
          );
          if (erased || available) {
            const realm = realms.find((row) => row.realm_id === ref.realmId)!;
            const observationSignature = JSON.stringify([
              signature(thread!),
              ...currentChain.map(signature),
              signature(revision!),
              realm,
              [...anchors.values(), ...extraPartitions].map((p) => [p.partitionNo, p.epoch]),
            ]);
            authoring.set(key, {
              state: erased ? 'erased' : 'available',
              signature: observationSignature,
              title: thread!.title,
              authorId: selected!.author_id,
              threadId: thread!.id,
              boardId: thread!.board_id,
              boardTitle: null,
              mediaIds: revision!.media_ids,
              currentRevision: selected!.head_id === revision!.id,
              revisionAllowed: revisionAllowed.get(selected!.id) === true,
            });
          } else {
            authoring.set(key, {
              state: 'concealed',
              signature: JSON.stringify([selected ?? null, revision ?? null, thread ?? null]),
              title: null,
              authorId: null,
              threadId: null,
              boardId: null,
              boardTitle: null,
              mediaIds: [],
              currentRevision: false,
              revisionAllowed: false,
            });
          }
        }
        if (
          !selected ||
          selected.visibility !== 'published' ||
          !revision ||
          !thread ||
          !exactRelation ||
          !exactPostAllowed ||
          !permitted.get(thread.id) ||
          revision.availability !== 'available'
        )
          continue;
        const seen = new Set<string>();
        const chainRows: Row[] = [];
        let post: Row | undefined = selected;
        let complete = false;
        while (post && chainRows.length < 33 && !seen.has(post.id)) {
          if (post.thread_id !== thread.id || !permitted.get(post.id)) break;
          seen.add(post.id);
          chainRows.push(post);
          if (post.parent_id === null) {
            complete = true;
            break;
          }
          post = posts.get(post.parent_id);
        }
        if (!complete) continue;
        const realm = realms.find((row) => row.realm_id === publicationRealm(thread));
        passed.set(
          key,
          JSON.stringify([
            signature(thread),
            ...chainRows.map(signature),
            signature(revision),
            ...(ref.subjectId ? [revision.sha256?.toString('hex'), revision.media_ids] : []),
            realm,
            [...anchors.values(), ...extraPartitions].map((p) => [p.partitionNo, p.epoch]),
          ]),
        );
      }
      const admitted = refs.filter((ref) => {
        const key = publicationKey(ref);
        return passed.has(key) && initial?.get(key) === passed.get(key);
      });
      const rules = admitted.filter((ref) => ref.realmId !== undefined);
      const introductions = admitted.filter((ref): ref is IntroductionReference => ref.subjectId !== undefined);
      return {
        passed,
        introductions,
        authoring,
        clientBodies: rules.length
          ? await presentationRuleBodies.run(client, {
              keys: JSON.stringify(rules.map((ref) => ({ route: route(ref.revisionId), id: ref.revisionId }))),
            })
          : [],
        introductionBodies: includeIntroductions
          ? await batchRows(
              client,
              'revision',
              [...new Set(introductions.map((ref) => ref.revisionId))].map((id) => batchKey(id)),
              true,
            )
          : [],
      };
    };
    return batchSnapshot(dependencies, ids, context, inspect, snapshotClient);
  };
}

type IntroductionPost = Pick<
  Extract<PostEntry, { availability: 'available' }>,
  'availability' | 'id' | 'threadId' | 'revisionId' | 'body' | 'mediaIds'
>;

/** One selected language per Subject. Discovery needs only disclosure, never the Post body. */
export async function prepareSubjectIntroductions(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  references: readonly IntroductionReference[],
  context: ReadContext,
) {
  if (references.length > RESOURCE_PAGE_LIMIT) throw new RangeError('Too many Subject introductions');
  const refs = references.flatMap(({ subjectId, postId, revisionId }) =>
    routeOf(postId) !== null && routeOf(postId) === routeOf(revisionId) ? [{ subjectId, postId, revisionId }] : [],
  );
  if (!refs.length) return;
  const round = await prepareExactPublishedPosts(dependencies, refs, context, false);
  const { value: initial } = await round();
  if (!initial.passed.size) return;
  return {
    readable: new Set(refs.filter((ref) => initial.passed.has(publicationKey(ref))).map((ref) => ref.subjectId)),
    async current() {
      const { value } = await round(initial.passed);
      return new Set(value.introductions.map(({ subjectId }) => subjectId));
    },
    async readPosts() {
      const { value: final } = await round(initial.passed, true);
      const posts = new Map<string, IntroductionPost>();
      const byRevision = Map.groupBy(final.introductions, (ref) => ref.revisionId);
      for (const row of final.introductionBodies) {
        if (!row.body || !row.sha256 || !row.thread_id) continue;
        const body = parseStoredDocument(row.body.toString('utf8'));
        if (!body || !createHash('sha256').update(serializeDocument(body)).digest().equals(row.sha256)) continue;
        for (const ref of byRevision.get(row.id) ?? []) {
          if (row.parent_id !== ref.postId || !row.subject_ids.includes(ref.subjectId)) continue;
          posts.set(ref.subjectId, {
            availability: 'available',
            id: ref.postId,
            threadId: row.thread_id,
            revisionId: row.id,
            mediaIds: row.media_ids,
            body,
          });
        }
      }
      return posts;
    },
  };
}

function publishedRulesBody(row: (typeof presentationRuleBodies)['~reylo']['element']): PresentedRules | null {
  if (!row.body || !row.body_sha256) return null;
  const body = parseStoredDocument(Buffer.from(row.body).toString('utf8'));
  if (!body || body.profile !== 'text' || !isSpdxLicense(row.licence)) return null;
  const canonical = serializeDocument(body);
  const digest = createHash('sha256').update(canonical).digest('hex');
  if (
    Buffer.byteLength(canonical) > realmRulesDocumentByteLimit ||
    digest !== Buffer.from(row.body_sha256).toString('hex')
  )
    return null;
  return { postId: row.post_id, revisionId: row.revision_id, body, licence: row.licence, sha256: digest };
}

/** Reuse the exact publication reader. The writer owns its final source, ancestry and Access observation. */
export async function preparePublishedRulesForReport(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  reference: RulesReference & { realmId: string },
  context: ReadContext,
  attempt: CommandAttempt,
) {
  const ref = { postId: reference.postId, revisionId: reference.revisionId, realmId: reference.realmId };
  const round = await prepareExactPublishedPosts(dependencies, [ref], context, false, attempt);
  const { value: initial } = await round();
  if (!initial.passed.has(publicationKey(ref))) return null;
  return async (client: AccessClient) => {
    const { value: final } = await round(initial.passed, false, client);
    const row = final.clientBodies[0];
    if (!row || row.post_id !== ref.postId || row.revision_id !== ref.revisionId) return null;
    return publishedRulesBody(row);
  };
}

async function readExactPublishedRulesInternal(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  inputReferences: readonly (RulesReference & { realmId: string })[],
  inputContext: ReadContext,
  includeAuthoring: boolean,
): Promise<{
  rules: ReadonlyMap<string, PresentedRules>;
  authoring: ReadonlyMap<string, ExactPublishedRulesAuthoringObservation>;
}> {
  if (inputReferences.length > 100) throw new RangeError('At most 100 rules references');
  const references = inputReferences.map(({ postId, revisionId, realmId }) => ({ postId, revisionId, realmId }));
  const refs = [...new Map(references.map((ref) => [`${ref.postId}/${ref.revisionId}/${ref.realmId}`, ref])).values()];
  if (!refs.length) return { rules: new Map(), authoring: new Map() };
  const round = await prepareExactPublishedPosts(dependencies, refs, inputContext, includeAuthoring);
  const initial = await round();
  const final = await round(initial.value.passed);
  const output = new Map<string, PresentedRules>();
  for (const row of final.value.clientBodies) {
    const rules = publishedRulesBody(row);
    if (!rules) continue;
    for (const ref of refs) {
      if (ref.postId !== row.post_id || ref.revisionId !== row.revision_id) continue;
      const key = `${ref.realmId}/${ref.postId}/${ref.revisionId}`;
      if (initial.value.passed.has(key) && initial.value.passed.get(key) === final.value.passed.get(key))
        output.set(key, rules);
    }
  }
  const authoring = new Map<string, ExactPublishedRulesAuthoringObservation>();
  if (includeAuthoring) {
    for (const ref of refs) {
      const key = `${ref.realmId}/${ref.postId}/${ref.revisionId}`;
      const before = initial.value.authoring.get(key);
      const after = final.value.authoring.get(key);
      if (!before || !after || before.state !== after.state || before.signature !== after.signature) {
        authoring.set(key, { state: 'concealed' });
      } else if (after.state === 'erased') {
        authoring.set(key, { state: 'erased' });
      } else if (after.state === 'available') {
        const rules = output.get(key);
        if (rules && after.authorId && after.threadId && after.boardId) {
          authoring.set(key, {
            state: 'available',
            rules,
            title: after.title,
            authorId: after.authorId,
            threadId: after.threadId,
            boardId: after.boardId,
            boardTitle: after.boardTitle,
            mediaIds: after.mediaIds,
            currentRevision: after.currentRevision,
            revisionAction:
              before.revisionAllowed === after.revisionAllowed
                ? after.revisionAllowed
                  ? 'allowed'
                  : 'denied'
                : 'unavailable',
          });
        } else authoring.set(key, { state: 'concealed' });
      } else authoring.set(key, { state: 'concealed' });
    }
  }
  return { rules: output, authoring };
}

export type NoticePostReference = Readonly<{ threadId: string; postId: string | null }>;
export type NoticePostContext = Readonly<{
  threadId: string;
  postId: string | null;
  publishedByDelegate?: true;
  boardId: string;
  threadTitle: string | null;
  boardTitle: string | null;
}>;

/** Current header-only disclosure for one bounded Inbox candidate page.
 * Target keys are processed by native partition. Bodies and revisions are not read. */
export async function readNoticePostContexts(
  dependencies: ContentReadDependencies,
  references: readonly NoticePostReference[],
  context: ReadContext,
): Promise<ReadonlyMap<string, NoticePostContext>> {
  return readPostReferenceContexts(dependencies, references, context, 'notice', (value) => value);
}

export type InboxPostContext = NoticePostContext & {
  place: { kind: 'global' } | { kind: 'realm'; id: string; title: string; address: string | null };
};

/** Publish the current place only for Inbox, after both the source and its place pass admission. */
export function readInboxPostContexts(
  dependencies: ContentReadDependencies,
  references: readonly NoticePostReference[],
  context: ReadContext,
): Promise<ReadonlyMap<string, InboxPostContext>> {
  return readPostReferenceContexts<InboxPostContext>(
    dependencies,
    references,
    context,
    'notice',
    (value, { realm }) => ({
      ...value,
      place: realm
        ? { kind: 'realm', id: realm.realm_id, title: realm.title, address: realm.address }
        : { kind: 'global' },
    }),
  );
}

/** A readable opening and a readable saved post are independent. A missing post
 * witness permits restart only when the opening itself survives both rounds. */
export async function readThreadPositionTargets(
  dependencies: ContentReadDependencies,
  positions: readonly { threadId: string; postId: string }[],
  context: ReadContext,
) {
  const references = positions.flatMap(({ threadId, postId }) => [
    { threadId, postId: null },
    { threadId, postId },
  ]);
  const targets = await readPostReferenceContexts(
    dependencies,
    references,
    context,
    'position',
    (value, { thread, partition, exactHead }) => ({
      exactHead,
      title: value.threadTitle,
      kind: thread.thread_kind!,
      anchor: { partition, epoch: partition.epoch, position: partition.position },
    }),
  );
  // Only the point reader can apply a buyer benefit or confirm an erased ancestor's
  // placeholder. Neither exception admits the opening or the saved target by itself.
  const confirmed = new Set<string>();
  for (const [key, candidate] of targets) {
    if (candidate.exactHead === null) {
      confirmed.add(key);
      continue;
    }
    const { threadId, postId, revisionId } = candidate.exactHead;
    const post = await readPostMetadata(dependencies, threadId, postId, context);
    if (post.anchor.epoch !== candidate.anchor.epoch) throw new ProblemError('partition_unavailable');
    if (!post.value) continue;
    if (post.value.id !== postId || post.value.threadId !== threadId || post.value.revisionId !== revisionId)
      throw new ProblemError('dependency_unavailable');
    confirmed.add(key);
  }
  return positions.flatMap(({ threadId, postId }) => {
    const thread = targets.get(`${threadId}/`);
    if (!thread) return [];
    const position = confirmed.has(`${threadId}/${postId}`)
      ? { state: 'saved' as const, postId }
      : { state: 'restart' as const };
    return [{ item: { threadId, title: thread.title, kind: thread.kind, position }, anchor: thread.anchor }];
  });
}

async function readPostReferenceContexts<T>(
  dependencies: ContentReadDependencies,
  references: readonly NoticePostReference[],
  context: ReadContext,
  purpose: 'notice' | 'position',
  project: (
    value: NoticePostContext,
    source: {
      thread: Row;
      partition: Partition;
      exactHead: { threadId: string; postId: string; revisionId: string } | null;
      realm: RealmBatchRow | null;
    },
  ) => T,
): Promise<ReadonlyMap<string, T>> {
  if (references.length > 200) throw new RangeError('At most 200 post references');
  const unique = [
    ...new Map(
      references
        .filter(
          (ref) =>
            routeOf(ref.threadId) !== null &&
            (ref.postId === null || routeOf(ref.postId) !== null) &&
            (ref.postId === null || routeOf(ref.threadId) === routeOf(ref.postId)),
        )
        .map((ref) => [`${ref.threadId}/${ref.postId ?? ''}`, ref] as const),
    ).values(),
  ];
  // Positions share one snapshot across all selected homes. Inbox keeps its partition batches.
  const requireOpening = purpose === 'position';
  const groups = requireOpening ? [unique] : Map.groupBy(unique, (ref) => partitionOf(route(ref.threadId))).values();
  const output = new Map<string, T>();
  for (const group of groups) {
    for (let offset = 0; offset < group.length; offset += 100) {
      const chunk = group.slice(offset, offset + 100);
      const ids = [...new Set(chunk.flatMap((ref) => [ref.threadId, ...(ref.postId ? [ref.postId] : [])]))];
      const round = async () => {
        const decisions = await prepareBoardPageDecisions(dependencies, context);
        return batchSnapshot({ pool: dependencies.pool }, ids, context, async (client, anchors) => {
          const threadIds = [...new Set(chunk.map((ref) => ref.threadId))];
          const threads = await visibleThreadRows(
            client,
            decisions,
            context.actor,
            threadIds.map((id) => batchKey(id)),
          );
          const threadById = new Map(threads.map((row) => [row.id, row]));
          const posts = new Map<string, Row>();
          const targets = chunk.flatMap((ref) => (ref.postId && threadById.has(ref.threadId) ? [ref.postId] : []));
          if (requireOpening) {
            for (const thread of threads) {
              if (thread.first_post_id && routeOf(thread.first_post_id) === routeOf(thread.id))
                targets.push(thread.first_post_id);
            }
          }
          let pending = [...new Set(targets)];
          for (let depth = 0; pending.length > 0 && depth < 33; depth++) {
            const rows = await batchRows(
              client,
              'post',
              pending.filter((id) => routeOf(id) !== null).map((id) => batchKey(id)),
            );
            for (const row of rows) posts.set(row.id, row);
            pending = [
              ...new Set(
                rows.flatMap((row) =>
                  row.parent_id && routeOf(row.parent_id) === routeOf(row.id) && !posts.has(row.parent_id)
                    ? [row.parent_id]
                    : [],
                ),
              ),
            ];
          }
          const publication = await readThreadPublicationBatch(client, decisions, context.actor, threads, anchors);
          const { realms, extraPartitions } = publication;
          const permitted = new Set<Row>();
          for (const [kind, values] of [
            ['thread', threads],
            ['post', [...posts.values()]],
          ] as const) {
            const byId = new Map(values.map((row) => [row.id, row]));
            const uniqueRows = [...byId.values()];
            for (let start = 0; start < uniqueRows.length; start += 100) {
              const batch = uniqueRows.slice(start, start + 100);
              const allowed = await decisions.decide(client, {
                action: `${kind}:read`,
                resourceType: `content.${kind}`,
                ids: batch.map((row) => row.id),
                eligibility: async () =>
                  Object.fromEntries(
                    batch.map((row) => [
                      row.id,
                      contentFloor(row, false, false, false, kind === 'post' ? row.revision_restriction : null),
                    ]),
                  ),
              });
              for (const row of batch)
                if (
                  row.availability === 'available' &&
                  !(kind === 'post' && row.revision_restriction === 'hard') &&
                  decisionAllowed(row, allowed[row.id], context.actor, false)
                )
                  permitted.add(row);
            }
          }

          // The partition query has no row order. Compare epochs by partition in both disclosure rounds.
          const epochs = [...anchors.values(), ...extraPartitions]
            .sort((left, right) => left.partitionNo - right.partitionNo)
            .map(({ partitionNo, epoch }) => [partitionNo, epoch]);
          const contexts = new Map<string, { value: T; witness: string }>();
          for (const reference of chunk) {
            const post = reference.postId === null ? null : posts.get(reference.postId);
            const thread = threadById.get(reference.threadId);
            if (post === undefined || !thread || !permitted.has(thread) || !publication.permits(thread)) continue;
            const opening = requireOpening && thread.first_post_id ? posts.get(thread.first_post_id) : undefined;
            if (
              requireOpening &&
              (!opening || opening.thread_id !== thread.id || opening.parent_id !== null || !permitted.has(opening))
            )
              continue;
            // An exception can only nominate this target for an independent metadata read.
            // Notifications, the opening and all other positions keep their own decisions.
            let exactHead =
              requireOpening &&
              context.actor.kind === 'account' &&
              post?.visibility === 'protected' &&
              post.availability === 'available' &&
              post.revision_restriction !== 'hard' &&
              post.head_id &&
              !permitted.has(post)
                ? { threadId: thread.id, postId: post.id, revisionId: post.head_id }
                : null;
            const chain: Row[] = [];
            const seen = new Set<string>();
            if (post) {
              if (post.thread_id !== reference.threadId) continue;
              let current: Row | undefined = post;
              let complete = false;
              while (current && chain.length < 33 && !seen.has(current.id)) {
                if (current.thread_id !== thread.id) break;
                if (!permitted.has(current) && !(exactHead && current === post)) {
                  if (!requireOpening || !post.head_id || !isErasedReplyAncestor(thread, post, current)) break;
                  exactHead = { threadId: thread.id, postId: post.id, revisionId: post.head_id };
                }
                seen.add(current.id);
                chain.push(current);
                // Ordinary post ancestry ends at a top-level post, which may be the opener.
                if (current.parent_id === null) {
                  complete = true;
                  break;
                }
                current = posts.get(current.parent_id);
              }
              if (!complete) continue;
            }
            const realm = realms.find((row) => row.realm_id === publicationRealm(thread)) ?? null;
            const value = {
              threadId: thread.id,
              postId: post?.id ?? null,
              ...((post ?? thread).published_by_delegate ? { publishedByDelegate: true as const } : {}),
              boardId: thread.board_id!,
              threadTitle: thread.title,
              boardTitle: null,
            } satisfies NoticePostContext;
            const witness = JSON.stringify([
              signature(thread),
              opening && signature(opening),
              ...chain.map(signature),
              exactHead,
              realm,
              epochs,
            ]);
            const partition = anchors.get(partitionOf(route(thread.id)))!;
            contexts.set(`${reference.threadId}/${reference.postId ?? ''}`, {
              value: project(value, { thread, partition, exactHead, realm }),
              witness,
            });
          }
          return contexts;
        });
      };

      const initial = await round();
      const final = await round();
      for (const reference of chunk) {
        const key = `${reference.threadId}/${reference.postId ?? ''}`;
        const before = initial.value.get(key);
        const after = final.value.get(key);
        // Skipping a changing but readable post could move first unread past it.
        if (requireOpening && after && before?.witness !== after.witness)
          throw new ProblemError('dependency_unavailable');
        if (before && after && before.witness === after.witness) output.set(key, after.value);
      }
    }
  }
  return output;
}

export type NoticeBoardContext = Readonly<{ boardId: string; boardTitle: string | null }>;

/** Current header-only disclosure for report outcomes that target a board. */
export async function readNoticeBoardContexts(
  dependencies: ContentReadDependencies,
  boardIds: readonly string[],
  context: ReadContext,
): Promise<ReadonlyMap<string, NoticeBoardContext>> {
  if (boardIds.length > 200) throw new RangeError('At most 200 notice board references');
  const groups = new Map<number, string[]>();
  for (const id of new Set(boardIds)) {
    const routeValue = routeOf(id);
    if (routeValue === null) continue;
    const partition = partitionOf(routeValue);
    const ids = groups.get(partition) ?? [];
    ids.push(id);
    groups.set(partition, ids);
  }
  const output = new Map<string, NoticeBoardContext>();
  for (const idsInPartition of groups.values()) {
    for (let offset = 0; offset < idsInPartition.length; offset += 100) {
      const ids = idsInPartition.slice(offset, offset + 100);
      const round = async () => {
        const decisions = await prepareBoardPageDecisions(dependencies, context);
        return batchSnapshot({ pool: dependencies.pool }, ids, context, async (client, anchors) => {
          const boards = await batchRows(
            client,
            'board',
            ids.map((id) => batchKey(id)),
          );
          const realmIds = [...new Set(boards.flatMap((board) => (board.realm_id ? [board.realm_id] : [])))];
          const realms = await batchRealms(client, realmIds);
          const extra = [...new Set(realmIds.map((id) => partitionOf(route(id))))].filter(
            (partition) => !anchors.has(partition),
          );
          const extraPartitions = await readPartitions(client, extra);
          if (extraPartitions.length !== extra.length) {
            const found = new Set(extraPartitions.map((partition) => partition.partitionNo));
            const missing = extra.find((partition) => !found.has(partition));
            throw new CommandUnavailableError('deadline', missing ?? extra[0]!);
          }
          const moved = extraPartitions.find((partition) => partition.writeState === 'moved');
          if (moved) throw new CommandUnavailableError('moved', moved.partitionNo, moved.movedTo);
          const parent = await decideBoardAndRealms(client, decisions, context.actor, boards, realms);
          const allowed =
            boards.length === 0
              ? {}
              : await decisions.decide(client, {
                  action: 'board:read',
                  resourceType: 'content.board',
                  ids: boards.map((board) => board.id),
                  eligibility: async () =>
                    Object.fromEntries(boards.map((board) => [board.id, contentFloor(board, false, false)])),
                });
          const result = new Map<string, { value: NoticeBoardContext; witness: string }>();
          for (const board of boards) {
            if (
              !decisionAllowed(board, allowed[board.id], context.actor, false) ||
              !parent.boards.get(board.id) ||
              (board.realm_id !== null && !parent.realms.get(board.realm_id))
            )
              continue;
            const realm = board.realm_id ? (realms.find((row) => row.realm_id === board.realm_id) ?? null) : null;
            result.set(board.id, {
              value: { boardId: board.id, boardTitle: board.title },
              witness: JSON.stringify([
                signature(board),
                board.title,
                realm,
                [...anchors.values(), ...extraPartitions].map((partition) => [partition.partitionNo, partition.epoch]),
              ]),
            });
          }
          return result;
        });
      };
      const initial = await round();
      const final = await round();
      for (const id of ids) {
        const before = initial.value.get(id);
        const after = final.value.get(id);
        if (before && after && before.witness === after.witness) output.set(id, after.value);
      }
    }
  }
  return output;
}

/** Current bounded board response composition. The native internal reader stays
 * independent, so exact post/rules reads cannot recurse into presentation. */
async function boardRecordRound(
  dependencies: ContentReadDependencies,
  ids: readonly string[],
  context: ReadContext,
  decisions: Awaited<ReturnType<typeof prepareBoardPageDecisions>>,
) {
  return batchSnapshot(dependencies, ids, context, async (client) => {
    const boards = await batchRows(
      client,
      'board',
      ids.map((id) => batchKey(id)),
    );
    const realms = await batchRealms(
      client,
      boards.flatMap((row) => (row.realm_id ? [row.realm_id] : [])),
    );
    const checked = await decideBoardAndRealms(client, decisions, context.actor, boards, realms);
    return new Map(
      boards
        .filter((row) => checked.boards.get(row.id) && (!row.realm_id || checked.realms.get(row.realm_id)))
        .map((row) => [row.id, row]),
    );
  });
}

/** Exact native board records for a containing page that owns presentation.
 * This uses the ordinary batch disclosure round and retains its private source
 * rows, not equality of public JSON. No connection survives either round.
 */
export async function observeBoardRecords(
  dependencies: ContentReadDependencies,
  inputBoardIds: readonly string[],
  inputContext: ReadContext,
): Promise<
  Readonly<{
    records: readonly Anchored<import('./model.ts').BoardRecord | null>[];
    current: () => Promise<boolean>;
  }>
> {
  if (inputBoardIds.length > 100) throw new RangeError('At most 100 board identities');
  const boardIds = [...inputBoardIds];
  const ids = [...new Set(boardIds)];
  if (!ids.length) return { records: [], current: async () => true };
  const context: ReadContext = { ...inputContext };
  const round = async () => {
    const decisions = await prepareBoardPageDecisions(dependencies, context);
    return boardRecordRound(dependencies, ids, context, decisions);
  };
  const initial = await round();
  return {
    records: boardIds.map((id) => {
      const row = initial.value.get(id);
      const partition = initial.anchors.get(partitionOf(route(id)))!;
      return {
        anchor: { partition, epoch: partition.epoch, position: partition.position },
        value: row ? boardView(row) : null,
      };
    }),
    async current() {
      const final = await round();
      for (const [id, row] of initial.value) {
        const current = final.value.get(id);
        const home = partitionOf(route(id));
        if (
          !current ||
          current.title !== row.title ||
          signature(current) !== signature(row) ||
          initial.anchors.get(home)?.epoch !== final.anchors.get(home)?.epoch
        )
          return false;
      }
      return true;
    },
  };
}

export async function readBoards(
  dependencies: ContentReadDependencies,
  inputBoardIds: readonly string[],
  inputContext: ReadContext,
): Promise<readonly Anchored<import('./model.ts').BoardView | null>[]> {
  if (inputBoardIds.length > 100) throw new RangeError('At most 100 board identities');
  if (!inputBoardIds.length) return [];
  const boardIds = [...inputBoardIds];
  const ids = [...new Set(boardIds)];
  const context: ReadContext = { ...inputContext };
  const decisions = await prepareBoardPageDecisions(dependencies, context);
  const round = () => boardRecordRound(dependencies, ids, context, decisions);
  const initial = await round();
  const presentations = await readCommunityPresentations(
    dependencies,
    [...new Set([...initial.value.values()].flatMap((row) => (row.realm_id ? [row.realm_id] : [])))],
    context,
  );
  const final = await round();
  return boardIds.map((id) => {
    const row = final.value.get(id);
    const partition = final.anchors.get(partitionOf(route(id)))!;
    const before = initial.value.get(id);
    const anchor = { partition, epoch: partition.epoch, position: partition.position };
    if (
      !row ||
      !before ||
      signature(row) !== signature(before) ||
      initial.anchors.get(partition.partitionNo)?.epoch !== partition.epoch
    )
      return { anchor, value: null };
    const community = row.realm_id ? presentations.get(row.realm_id) : null;
    if (row.realm_id && !community) return { anchor, value: null };
    return { anchor, value: { ...boardView(row), community: community ?? null } };
  });
}

/** Edition publication enrolls just the selected source post. Ancestors keep their
 * ordinary read formula; this port cannot authorize an ordinary post route. */
export function prepareEditionSource(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  source: ContentEditionSource,
  context: ReadContext,
  time: AuthoritativeTime,
  accessContext: AccessContext,
  ordinarySource: boolean,
) {
  return prepareEditionSourceAuthority(dependencies, source, time, accessContext, ordinarySource, (action, anchor) =>
    accessCheck(dependencies.access, context.actor, action, anchor.resource, accessContext),
  );
}

/** Native publisher checks restore separately for every action and exact resource.
 * This never creates a workflow ReadContext or supplies a buyer identity. */
export function prepareEditionPublisherSource(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  source: ContentEditionSource,
  operation: DurableOperationAnchor,
  restorer: InitiatorRestorer,
  time: AuthoritativeTime,
  accessContext: AccessContext,
) {
  return prepareEditionSourceAuthority(dependencies, source, time, accessContext, true, async (action, anchor) => {
    try {
      const actor = await restorer.restoreInitiator({ operation, action, anchor, context: accessContext }, time);
      if (actor.accountId !== source.creatorAccountId) throw new AccessUnavailableError('overloaded');
      const publisherContext = commandAccessContext(accessContext, {
        time,
        partition: partitionOf(anchor.resource.route),
        basis: {
          actorAccountId: actor.accountId,
          clientId: actor.clientId,
          requestedBy: actor.requestedBy,
        },
      });
      return accessCheck(dependencies.access, actor, action, anchor.resource, publisherContext);
    } catch (error) {
      if (error instanceof DurableInitiatorUnavailableError) throw new AccessUnavailableError('overloaded');
      throw error;
    }
  });
}

async function prepareEditionSourceAuthority(
  dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>,
  source: ContentEditionSource,
  time: AuthoritativeTime,
  accessContext: AccessContext,
  ordinarySource: boolean,
  authorize: EditionSourceAuthorization,
): Promise<Readonly<{
  check(client: AccessClient): Promise<boolean>;
  final(): Promise<boolean>;
}> | null> {
  const context = accessContext;
  const subject = await prepareEditionSubject(dependencies, source.targetSubjectId, time, accessContext, authorize);
  if (!subject) return null;
  const live = (value: Chain | null): value is Chain =>
    !!value &&
    !value.thread.interactive_pilot &&
    !!value.revision &&
    value.revision.revision_restriction !== 'hard' &&
    value.revision.id === source.revisionId &&
    value.revision.parent_id === source.postId &&
    value.revision.availability === 'available' &&
    value.revision.subject_ids.includes(source.targetSubjectId) &&
    value.revision.sha256?.toString('hex') === source.sha256 &&
    value.revision.licence === source.licence &&
    value.posts[0]?.author_id === source.creatorAccountId &&
    [value.thread, ...value.posts].every(
      (row) => row.availability === 'available' && ['published', 'protected'].includes(row.visibility),
    );
  const observed = await snapshot(dependencies, source.threadId, context, (client) =>
    chain(client, source.threadId, source.postId, source.revisionId),
  );
  const initial = observed.value;
  if (!live(initial)) return null;
  const realmId = publicationRealm(initial.thread);
  if (realmId === undefined) return null;
  const realmHead = async (client: AccessClient) => {
    const { rows } = await client.query<{ head_revision_id: string }>(
      `SELECT head_revision_id FROM community.realm
       WHERE route=$1 AND realm_id=$2 AND state='active' AND created_at <= $3::timestamptz`,
      [route(realmId!), realmId, authoritativeTimeValue(time)],
    );
    return rows[0]?.head_revision_id;
  };
  const parentHead = realmId ? (await snapshot(dependencies, realmId, context, realmHead)).value : undefined;
  if (realmId && parentHead === undefined) return null;
  const realmResource = realmId
    ? {
        route: route(realmId),
        id: realmId,
        eligibility: realmReadEligibility({ route: route(realmId), id: realmId }),
      }
    : null;
  const realmValid = async (client: AccessClient) =>
    parentHead !== undefined && (await realmHead(client)) === parentHead;
  const realmCheck = realmResource
    ? await authorize('realm:read', { resource: realmResource, validate: realmValid })
    : null;
  const realmAllowed = async () =>
    !realmId ||
    (
      await snapshot(
        dependencies,
        realmId,
        context,
        async (client) => (await realmValid(client)) && (await realmCheck!(client, time)),
      )
    ).value;
  // Native pending erasure is checked at the creator's independently anchored home.
  const fenceOpen = async () =>
    (
      await snapshot(dependencies, source.creatorAccountId, context, async (client) => {
        const result = await client.query<{ open: boolean }>(
          `SELECT a.state='active' AND NOT EXISTS (
         SELECT 1 FROM content.erasure_fence f WHERE f.route=a.route AND f.account_id=a.account_id
         AND f.closed_at IS NOT NULL) AS open
       FROM access.account a WHERE a.route=$1 AND a.account_id=$2`,
          [route(source.creatorAccountId), source.creatorAccountId],
        );
        return result.rows[0]?.open === true;
      })
    ).value;
  if (!(await realmAllowed()) || !(await fenceOpen())) return null;
  const rows = [initial.thread, ...initial.posts.filter((row, index) => ordinarySource || index > 0)];
  const checks: AccessCheck[] = [];
  for (const row of rows)
    checks.push(
      await authorize(`${row.kind}:read`, {
        resource: readResource(
          row,
          observed,
          false,
          false,
          false,
          undefined,
          row === initial.posts[0] && initial.revision?.revision_restriction === 'public',
        ),
        async validate(client) {
          const current = await point(client, row.kind, row.id, row.thread_id ?? row.id);
          return !!current && signature(current) === signature(row);
        },
      }),
    );
  const check = async (client: AccessClient): Promise<boolean> => {
    const current = await chain(client, source.threadId, source.postId, source.revisionId);
    if (!live(current) || fingerprint(current) !== fingerprint(initial)) return false;
    for (const check of checks) if (!(await check(client, time))) return false;
    return true;
  };
  return {
    check,
    async final() {
      if (!(await subject.final()) || !(await realmAllowed()) || !(await fenceOpen())) return false;
      return (await snapshot(dependencies, source.threadId, context, check)).value;
    },
  };
}
