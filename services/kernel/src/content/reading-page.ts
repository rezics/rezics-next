import { hasQueryAccounting } from '../database/pool.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import readOpening from './reading-opening.sql';
import { disclosedReviewSelection } from './review-tags.ts';
import { discussionActionResources } from './viewer-actions.ts';
import { readRealm } from '../community/realm-read.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { memoizedValue } from '../memoized.ts';
import { readAccountDiscoverySummaries, readPublicIdentities, readViewerActions } from './access-port.ts';
import type { ViewerActionBindings } from '../access/content-adapter.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import { MAX_DOCUMENT_BYTES } from './document.ts';
import { readAuthorErasureAdmission, type AuthorErasureAdmission } from './author-erasure-admission.ts';
import { BoardSlowAdmissionUnavailableError, readBoardSlowMode } from './board-slow.ts';
import { ownThreadWatchPoint, readSubjectThreadWatchStates, readThreadWatchState } from './watch.ts';
import { withReadConnection } from './read-connection.ts';
import {
  ContentNotFoundError,
  withThreadReadAdmission,
  prepareThreadPostPage,
  ownReviewSelection,
  readReplyClosures,
  readThread,
  readPost,
  withReactionCountsAndCoverage,
  withViewerReactions,
  readBoard,
  snapshot,
  contentSourceWitness,
  readCitationDisclosure,
  readCitationQuestions,
  threadPostSelectionWitness,
} from './reads.ts';
import type { ContentReadDependencies, PostEntry, ThreadView, ViewerReactionKind } from './reads.ts';
import type { Anchored, AnchoredPosition, ReadContext } from './model.ts';
import type { ViewerActionResources } from '../access/viewer-actions.ts';
import { AcceptedAnswerPreviewSchema, ItemViewSchema, ErasedPlaceholderSchema, ThreadViewSchema } from './schemas.ts';
import { routeOf } from '../route/route.ts';
import { createConversationActivityBatch, createDiscussionOpeningActivityBatch } from './conversation-activity.ts';
import { ReadingPageActivitySchema, selectReadingPageActivity } from './reading-page-activity.ts';
import { prepareReadingPageReviewContext, ReadingPageReviewContextSchema } from './reading-page-context.ts';
import { readReadingPageDocumentMedia, ReadingPageDocumentMediaSchema } from './reading-page-documents.ts';
import { readReadingPageMentions, ReadingPageMentionsSchema } from './reading-page-mentions.ts';
import { allowsAnswer } from './answer-policy.ts';
import readAnswerPolicy from './read-answer-policy.sql';
import { readAcceptedAnswerPreview } from './accepted-answer.ts';

const closed = { additionalProperties: false } as const;
export const READING_PAGE_REPLY_LIMIT = 20;
const RAW_REPLY_PAGE_LIMIT = READING_PAGE_REPLY_LIMIT + 1;
export const READING_PAGE_REQUEST_BYTES = 8 * 1024;
const READING_PAGE_IDENTITY_LIMIT = READING_PAGE_REPLY_LIMIT + 1;
const READING_PAGE_REFERENCE_LIMIT = READING_PAGE_REPLY_LIMIT + 2;
const MAX_AUTHOR_DISPLAY_BYTES = 32 * 1024;
const MAX_REACTION_BYTES = 16 * 1024;
const MAX_OTHER_ENVELOPE_BYTES = 256 * 1024;
const MAX_DOCUMENT_MEDIA_ENVELOPE_BYTES = 256 * 1024;
export const READING_CARD_REFERENCE_LIMIT = READING_PAGE_REPLY_LIMIT;
const READING_CARD_IDENTITY_LIMIT = READING_CARD_REFERENCE_LIMIT * 3;
const READING_CARD_ACTION_REFERENCE_LIMIT = READING_CARD_REFERENCE_LIMIT * 3;
const READING_CARD_ENVELOPE_BYTES = 8 * 1024 * 1024;
// A JSON string can expand a source byte to six bytes when controls are escaped.
export function READING_PAGE_RESPONSE_BYTES() {
  return memoizedValue(
    READING_PAGE_RESPONSE_BYTES,
    () =>
      READING_PAGE_IDENTITY_LIMIT * MAX_DOCUMENT_BYTES * 6 +
      READING_PAGE_IDENTITY_LIMIT * MAX_AUTHOR_DISPLAY_BYTES +
      MAX_OTHER_ENVELOPE_BYTES +
      MAX_DOCUMENT_MEDIA_ENVELOPE_BYTES,
  );
}

const ReactionFreshnessSchema = t.Union([
  t.Object({ epoch: t.Integer({ minimum: 0 }), position: t.String({ pattern: '^(0|[1-9][0-9]*)$' }) }, closed),
  t.Null(),
]);
const AvatarSchema = t.Union([
  t.Object(
    {
      media: t.String({ format: 'uuid' }),
      width: t.Integer({ minimum: 1 }),
      height: t.Integer({ minimum: 1 }),
      placeholder: t.Object(
        { thumbhash: t.String({ maxLength: 44 }), color: t.String({ pattern: '^#[0-9a-f]{6}$' }) },
        closed,
      ),
      variants: t.Array(
        t.Object({ format: t.Union([t.Literal('avif'), t.Literal('webp')]), width: t.Integer({ minimum: 1 }) }, closed),
        { maxItems: 12 },
      ),
      focalPoint: t.Union([
        t.Object({ x: t.Number({ minimum: 0, maximum: 1 }), y: t.Number({ minimum: 0, maximum: 1 }) }, closed),
        t.Null(),
      ]),
      credit: t.Null(),
    },
    closed,
  ),
  t.Null(),
]);
const LiveAuthorSchema = t.Unsafe<AuthorView>(
  t.Object(
    {
      id: t.String({ format: 'uuid' }),
      displayName: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
      handle: t.Union([t.String({ maxLength: 64 }), t.Null()]),
      avatar: AvatarSchema,
    },
    closed,
  ),
);
const AuthorSchema = t.Union([
  LiveAuthorSchema,
  t.Object(
    {
      id: t.String({ format: 'uuid' }),
      kind: t.Union([t.Literal('actor'), t.Literal('organization')]),
      state: t.Literal('deleted'),
    },
    closed,
  ),
]);
type ReadingPageAuthor = Static<typeof AuthorSchema>;

function ReadingEntrySchema() {
  return memoizedValue(ReadingEntrySchema, () => {
    const SafeWithheldEntrySchema = t.Object(
      {
        id: t.String({ format: 'uuid' }),
        threadId: t.String({ format: 'uuid' }),
        route: ErasedPlaceholderSchema.properties.route,
        parentId: t.Union([t.String({ format: 'uuid' }), t.Null()]),
        removed: t.Literal(true),
        availability: t.Literal('withheld'),
        body: t.Null(),
        sha256: t.Null(),
      },
      closed,
    );
    return t.Union([ItemViewSchema(), ErasedPlaceholderSchema, SafeWithheldEntrySchema]);
  });
}
const OperationStateSchema = t.Union([
  t.Literal('available'),
  t.Literal('sign_in_required'),
  t.Literal('denied'),
  t.Literal('withheld'),
  t.Literal('unavailable'),
  t.Literal('not_applicable'),
]);
const OperationSchema = t.Object(
  {
    action: t.String(),
    operationId: t.String(),
    state: OperationStateSchema,
  },
  closed,
);
const ReplyStateSchema = t.Union([
  t.Literal('available'),
  t.Literal('sign_in_required'),
  t.Literal('denied'),
  t.Literal('withheld'),
  t.Literal('unavailable'),
]);
export const ReadingPageQuerySchema = t.Object(
  { cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })), sort: t.Optional(t.Literal('new')) },
  closed,
);
export function ReadingPageResponseSchema() {
  return memoizedValue(ReadingPageResponseSchema, () =>
    t.Object(
      {
        target: t.Object(
          {
            threadId: t.String({ format: 'uuid' }),
            boardId: t.String({ format: 'uuid' }),
            boardSecurityRevision: t.String({ pattern: '^[1-9][0-9]*$' }),
          },
          closed,
        ),
        viewer: t.Union([
          t.Object({ kind: t.Literal('anonymous') }, closed),
          t.Object({ kind: t.Literal('account'), id: t.String({ format: 'uuid' }) }, closed),
        ]),
        query: t.Object(
          { cursor: t.Union([t.String(), t.Null()]), limit: t.Literal(READING_PAGE_REPLY_LIMIT) },
          closed,
        ),
        thread: ThreadViewSchema(),
        conversationActivity: ReadingPageActivitySchema,
        documentMedia: ReadingPageDocumentMediaSchema(),
        replies: t.Object(
          {
            items: t.Array(ReadingEntrySchema(), { maxItems: READING_PAGE_REPLY_LIMIT }),
            next: t.Union([t.String(), t.Null()]),
          },
          closed,
        ),
        authors: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            items: t.Array(AuthorSchema, { maxItems: READING_PAGE_IDENTITY_LIMIT }),
          },
          closed,
        ),
        mentions: t.Optional(ReadingPageMentionsSchema),
        actions: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            references: t.Array(
              t.Object(
                {
                  type: t.Union([t.Literal('content.thread'), t.Literal('content.post')]),
                  id: t.String({ format: 'uuid' }),
                  sourceRevisionId: t.Optional(t.String({ format: 'uuid' })),
                  state: t.Union([t.Literal('current'), t.Literal('withheld')]),
                  operations: t.Array(OperationSchema, { maxItems: 256 }),
                },
                closed,
              ),
              { maxItems: READING_PAGE_REFERENCE_LIMIT },
            ),
            reply: t.Object({ state: ReplyStateSchema }, closed),
          },
          closed,
        ),
        watch: t.Union([
          t.Object({ state: t.Literal('current'), watching: t.Boolean() }, closed),
          t.Object({ state: t.Literal('sign_in_required') }, closed),
          t.Object({ state: t.Literal('unavailable'), retryable: t.Literal(true) }, closed),
        ]),
        slowMode: t.Union([
          t.Object(
            {
              state: t.Literal('current'),
              intervalSeconds: t.Integer({ minimum: 0, maximum: 86400 }),
              retryAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
              nextEligibleAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
              canChange: t.Boolean(),
              exempt: t.Boolean(),
              admissionState: t.Union([t.Literal('ready'), t.Literal('interval'), t.Literal('pending')]),
              retryAfterSeconds: t.Integer({ minimum: 0, maximum: 86400 }),
            },
            closed,
          ),
          t.Object({ state: t.Literal('unavailable'), retryable: t.Literal(true) }, closed),
        ]),
        currentness: t.Object(
          {
            source: t.Literal('current'),
            place: t.Literal('current'),
            reactions: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            authors: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            actions: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            watch: t.Union([t.Literal('current'), t.Literal('sign_in_required'), t.Literal('unavailable')]),
            slowMode: t.Union([t.Literal('current'), t.Literal('unavailable')]),
          },
          closed,
        ),
        reactionsAsOf: ReactionFreshnessSchema,
        hasPoll: t.Optional(t.Literal(true)),
        openingReferences: t.Optional(
          t.Object(
            {
              revisionId: t.String({ format: 'uuid' }),
              primarySubjectId: t.Union([t.String({ format: 'uuid' }), t.Null()]),
            },
            closed,
          ),
        ),
        answerSelectionEnabled: t.Optional(t.Literal(true)),
        reviewContext: t.Optional(ReadingPageReviewContextSchema()),
        acceptedAnswer: t.Optional(AcceptedAnswerPreviewSchema),
        authorErasure: t.Optional(t.Object({ authorId: t.String({ format: 'uuid' }), mayErase: t.Boolean() }, closed)),
      },
      closed,
    ),
  );
}

export type ReadingPageViewerActionRuntime = Readonly<{
  access: Access;
  resources: ViewerActionResources;
  bindings: ViewerActionBindings;
  guestSecurity: ReadonlyMap<string, 'anonymous' | 'authenticated' | 'unknown'>;
  clock: () => Date;
}>;
export type ReadingPageDependencies = ContentReadDependencies &
  Readonly<{
    routeKey: Uint8Array;
    viewerActionRuntime?: () => ReadingPageViewerActionRuntime;
  }>;

/** A consumer-selected, exact native reference. `placeId` binds the selection scope.
 * Subject selections retain the exact Subject and publication place. */
export type SelectedReadingCardReference =
  | Readonly<{
      type: 'content.thread';
      id: string;
      placeId: string;
      sourceRevisionId: string | null;
      subjectId?: string;
    }>
  | Readonly<{
      type: 'content.post';
      id: string;
      threadId: string;
      placeId: string;
      threadRevisionId: string | null;
      sourceRevisionId: string | null;
    }>;

export type SelectedReadingCardBatchResult = Readonly<{
  viewer: { kind: 'anonymous' } | { kind: 'account'; id: string };
  selected: readonly Readonly<{
    reference: SelectedReadingCardReference;
    state: 'current' | 'erased' | 'withheld';
    reply: Readonly<{ state: 'available' | 'sign_in_required' | 'denied' | 'withheld' | 'unavailable' }>;
    source?: Readonly<{
      threadId: string;
      placeId: string;
      sourceRevisionId: string | null;
      threadSecurityRevision: string;
      sourceSecurityRevision: string | null;
      placeSecurityRevision: string;
    }>;
  }>[];
  authors: Readonly<{ state: 'current' | 'unavailable'; retryable: boolean; items: readonly AuthorView[] }>;
  reactions: Readonly<{
    state: 'current' | 'unavailable';
    retryable: boolean;
    items: readonly SelectedReadingCardReaction[];
    reactionsAsOf: Readonly<{ epoch: number; position: string }> | null;
  }>;
  actions: Readonly<{ state: 'current' | 'unavailable'; retryable: boolean; references: readonly ReadingReference[] }>;
  watch: Readonly<{
    state: 'current' | 'sign_in_required' | 'unavailable';
    retryable: boolean;
    items: readonly Readonly<{
      threadId: string;
      state: 'current' | 'sign_in_required' | 'unavailable';
      watching?: boolean;
    }>[];
  }>;
  currentness: Readonly<{
    source: 'current';
    place: 'current';
    reactions: 'current' | 'unavailable';
    authors: 'current' | 'unavailable';
    actions: 'current' | 'unavailable';
    watch: 'current' | 'sign_in_required' | 'unavailable';
  }>;
  anchors: readonly AnchoredPosition[];
}>;

export type SelectedReadingCardReaction = Readonly<{
  type: 'content.thread' | 'content.post';
  id: string;
  state: 'current' | 'unavailable' | 'not_applicable';
  counts?: Readonly<Partial<Record<string, number>>>;
  viewerSelection?: string | null;
}>;

export type ContentReadingCardBatch = Readonly<{
  selected: readonly SelectedReadingCardReference[];
  finish(): Promise<SelectedReadingCardBatchResult>;
}>;

type ReadingReactionFields = {
  readonly viewerReaction?: ViewerReactionKind | null;
  readonly reactions?: Readonly<Partial<Record<ViewerReactionKind, number>>>;
};
type EntryWithReaction = PostEntry & ReadingReactionFields;
type AccountSummaryMap = Awaited<ReturnType<typeof readAccountDiscoverySummaries>>;
type AccountSummaryValue = AccountSummaryMap extends ReadonlyMap<string, infer Value> ? Value : never;
type AccountSummary = NonNullable<AccountSummaryValue>;
type AuthorView = Pick<AccountSummary, 'id' | 'displayName' | 'handle' | 'avatar'>;
type SafeWithheldEntry = Readonly<{
  id: string;
  threadId: string;
  route: number;
  parentId: string | null;
  removed: true;
  availability: 'withheld';
  body: null;
  sha256: null;
}>;
type ControlState = 'available' | 'sign_in_required' | 'denied' | 'withheld' | 'unavailable' | 'not_applicable';
type OperationState = Exclude<ControlState, 'withheld'>;
type ReplyState = 'available' | 'sign_in_required' | 'denied' | 'withheld' | 'unavailable';
type ReadingWatchState =
  | { state: 'current'; watching: boolean }
  | { state: 'sign_in_required' }
  | { state: 'unavailable'; retryable: true };
type ReadingOperation = { action: string; operationId: string; state: OperationState };
type ReadingReference = {
  type: 'content.thread' | 'content.post';
  id: string;
  sourceRevisionId?: string;
  state: 'current' | 'withheld';
  operations: ReadingOperation[];
};

function safeEntry(
  entry: EntryWithReaction,
): Exclude<EntryWithReaction, { availability: 'withheld' }> | SafeWithheldEntry {
  if (entry.availability !== 'withheld') return entry;
  return {
    id: entry.id,
    threadId: entry.threadId,
    route: entry.route,
    parentId: entry.parentId,
    removed: true,
    availability: 'withheld',
    body: null,
    sha256: null,
  };
}

function entryWitness(entry: PostEntry) {
  const hasRevision = 'revisionId' in entry;
  return [
    entry.id,
    entry.threadId,
    entry.route,
    entry.parentId,
    entry.availability,
    hasRevision ? entry.revisionId : null,
    entry.sha256,
    entry.availability === 'available' ? entry.presentation : undefined,
    'securityRevision' in entry ? entry.securityRevision : null,
    'visibility' in entry ? entry.visibility : null,
    'authorId' in entry ? entry.authorId : null,
    'boardId' in entry ? entry.boardId : null,
    'voteCitation' in entry ? (entry.voteCitations ?? entry.voteCitation) : null,
    readCitationDisclosure(entry),
    readCitationQuestions(entry),
    contentSourceWitness(entry),
  ];
}

export function readingPageEntryWitness(entry: PostEntry): string {
  return JSON.stringify(entryWitness(entry));
}

function threadWitness(thread: ThreadView) {
  return JSON.stringify([
    thread.id,
    thread.route,
    thread.authorId,
    thread.interactivePilot,
    thread.kind,
    thread.title,
    thread.licence,
    thread.subjectIds,
    thread.boardId,
    thread.placeId,
    thread.visibility,
    thread.securityRevision,
    thread.availability,
    thread.firstPost && entryWitness(thread.firstPost),
  ]);
}

function boardWitness(board: NonNullable<Awaited<ReturnType<typeof readBoard>>['value']>) {
  return JSON.stringify([
    board.id,
    board.route,
    board.realmId,
    board.title,
    board.purpose,
    board.visibility,
    board.securityRevision,
    board.availability,
    board.createdAt,
  ]);
}

function sameAdmission(
  first: Awaited<ReturnType<typeof readBoardSlowMode>>,
  last: Awaited<ReturnType<typeof readBoardSlowMode>>,
) {
  // Pending advice is always one second from observation. Only an interval has
  // an absolute eligibility boundary. A ticking countdown is not a policy change.
  return (
    first.admissionState === last.admissionState &&
    first.intervalSeconds === last.intervalSeconds &&
    first.canChange === last.canChange &&
    first.exempt === last.exempt &&
    (last.admissionState === 'pending' ||
      (first.retryAt === last.retryAt && first.nextEligibleAt === last.nextEligibleAt))
  );
}

function replyWitness(entries: readonly PostEntry[]) {
  return JSON.stringify(entries.map(entryWitness));
}

function requireSelectedLimit(thread: ThreadView, entries: readonly PostEntry[]): void {
  if (!thread.firstPost || entries.length > READING_PAGE_REPLY_LIMIT)
    throw new ProblemError('dependency_unavailable', { detail: 'The current reading page exceeded its native bound' });
}

async function readReplyPage(selection: Awaited<ReturnType<typeof prepareThreadPostPage>>) {
  const page = await selection.posts();
  return { page, replies: page.entries.filter((entry) => entry.id !== selection.value.firstPost.id) };
}

function authorIds(opening: PostEntry, replies: readonly PostEntry[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const entry of [opening, ...replies]) {
    if (entry.availability !== 'available' || !('authorId' in entry) || seen.has(entry.authorId)) continue;
    seen.add(entry.authorId);
    ids.push(entry.authorId);
  }
  if (ids.length > READING_PAGE_IDENTITY_LIMIT) throw new RangeError('Reading page identity bound exceeded');
  return ids;
}

function applicableBindings(bindings: ViewerActionBindings, type: ReadingReference['type'], id: string) {
  return (bindings.get(type) ?? []).filter(
    (binding) => binding.fixedResourceId === undefined || binding.fixedResourceId === id,
  );
}

export function readingPageOperationState(
  actor: Actor,
  operationId: string,
  allowed: ReadonlySet<string>,
  guestSecurity: ReadonlyMap<string, 'anonymous' | 'authenticated' | 'unknown'>,
  watch:
    | { state: 'current'; watching: boolean }
    | { state: 'sign_in_required' }
    | { state: 'unavailable'; retryable: true },
): OperationState {
  if (operationId === 'thread.watch_state') return 'not_applicable';
  if (operationId === 'thread.watch' || operationId === 'thread.unwatch') {
    if (watch.state === 'unavailable') return 'unavailable';
    if (actor.kind === 'anonymous') return 'sign_in_required';
    if (watch.state !== 'current') return 'unavailable';
    if ((operationId === 'thread.watch' && watch.watching) || (operationId === 'thread.unwatch' && !watch.watching))
      return 'not_applicable';
  }
  if (actor.kind === 'anonymous') {
    const security = guestSecurity.get(operationId) ?? 'unknown';
    if (security === 'authenticated') return 'sign_in_required';
    if (security === 'unknown') return 'unavailable';
  }
  if (allowed.has(operationId)) return 'available';
  return 'denied';
}

function projectedReferences(
  actor: Actor,
  bindings: ViewerActionBindings,
  guestSecurity: ReadonlyMap<string, 'anonymous' | 'authenticated' | 'unknown'>,
  references: readonly Readonly<{ type: ReadingReference['type']; id: string; sourceRevisionId?: string }>[],
  results: readonly Readonly<{
    type: string;
    id: string;
    error?: string;
    viewerActions?: readonly { action: string; operations: readonly string[] }[];
  }>[],
  watch: ReadingWatchState | ReadonlyMap<string, ReadingWatchState>,
  closed: ReadonlySet<string>,
): ReadingReference[] {
  const byKey = new Map(results.map((result) => [`${result.type}/${result.id}`, result]));
  return references.map((reference) => {
    const result = byKey.get(`${reference.type}/${reference.id}`);
    if (!result || result.error === 'not_found') return { ...reference, state: 'withheld', operations: [] };
    const permitted = new Set((result.viewerActions ?? []).flatMap((entry) => entry.operations));
    const referenceWatch =
      'state' in watch
        ? watch
        : (watch.get(reference.id) ?? { state: 'unavailable' as const, retryable: true as const });
    const operations = applicableBindings(bindings, reference.type, reference.id).map((binding) => ({
      action: binding.action,
      operationId: binding.operationId,
      state:
        binding.operationId === 'post.create' && closed.has(reference.id)
          ? ('denied' as const)
          : readingPageOperationState(actor, binding.operationId, permitted, guestSecurity, referenceWatch),
    }));
    return { ...reference, state: 'current', operations };
  });
}

function guestCatalogueReady(
  actor: Actor,
  bindings: ViewerActionBindings,
  guestSecurity: ReadonlyMap<string, 'anonymous' | 'authenticated' | 'unknown'>,
  references: readonly Readonly<{ type: ReadingReference['type']; id: string }>[],
) {
  return (
    actor.kind === 'account' ||
    references.every((reference) =>
      applicableBindings(bindings, reference.type, reference.id).every((binding) => {
        const classification = guestSecurity.get(binding.operationId);
        return classification === 'anonymous' || classification === 'authenticated';
      }),
    )
  );
}

function responseBytes(value: unknown): number {
  return new TextEncoder().encode(
    JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? item.toString() : item)),
  ).byteLength;
}

function identityAuthors(ids: readonly string[], summaries: ReadonlyMap<string, AccountSummaryValue>) {
  return ids.flatMap((id) => {
    const summary = summaries.get(id);
    return summary ? [{ id, displayName: summary.displayName, handle: summary.handle, avatar: summary.avatar }] : [];
  });
}

// A missing discovery summary is not proof of deletion. Only resolve IDs disclosed by this page.
async function readingPageAuthors(
  pool: ReadingPageDependencies['pool'],
  ids: readonly string[],
  summaries: AccountSummaryMap,
  deadline: number,
): Promise<ReadingPageAuthor[]> {
  const live = identityAuthors(ids, summaries);
  if (live.length === ids.length) return live;

  const unresolved = ids.filter((id) => !summaries.get(id));
  const routes = unresolved.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Invalid reading page author identity');
    return route;
  });
  const identities = await withReadConnection(pool, deadline, ({ client }) =>
    readPublicIdentities(client, routes, unresolved),
  );
  const byId = new Map<string, ReadingPageAuthor>(live.map((author) => [author.id, author]));
  for (const { id, kind, state } of identities) {
    if (state === 'deleted') byId.set(id, { id, kind, state });
  }
  return ids.flatMap<ReadingPageAuthor>((id) => byId.get(id) ?? []);
}

function maxReferenceProjection(
  bindings: ViewerActionBindings,
  refs: readonly Readonly<{ type: ReadingReference['type']; id: string; sourceRevisionId?: string }>[],
) {
  return refs.map((reference) => ({
    ...reference,
    state: 'current' as const,
    operations: applicableBindings(bindings, reference.type, reference.id).map((binding) => ({
      action: binding.action,
      operationId: binding.operationId,
      state: 'sign_in_required' as const,
    })),
  }));
}

type SelectedThreadSource = {
  threadId: string;
  placeId: string;
  expectedOpeningRevisionId: string | null;
  subjectId?: string;
  state: 'current' | 'withheld';
  witness?: string;
  placeWitness?: string;
  publicationPlaceId?: string;
  threadSecurityRevision?: string;
  placeSecurityRevision?: string;
  openingPostId?: string;
  openingRevisionId?: string | null;
  openingSecurityRevision?: string | null;
  threadState?: 'available' | 'erased';
  openingState?: 'available' | 'erased';
  openingAuthorId?: string;
  authorId?: string;
};

type SelectedPostSource = {
  reference: Extract<SelectedReadingCardReference, { type: 'content.post' }>;
  state: 'current' | 'erased' | 'withheld';
  witness?: string;
  revisionId?: string | null;
  securityRevision?: string | null;
  authorId?: string;
};

type SelectedPlaceSource = {
  state: 'current' | 'withheld';
  witness?: string;
  securityRevision?: string;
};

async function readSelectedPlace(
  dependencies: ReadingPageDependencies,
  scopeId: string,
  publicationPlaceId: string,
  context: ReadContext,
): Promise<SelectedPlaceSource & { anchor?: AnchoredPosition }> {
  if (scopeId !== publicationPlaceId) {
    const board = await readBoard(dependencies, scopeId, context);
    return board.value
      ? {
          state: 'current',
          witness: boardWitness(board.value),
          securityRevision: board.value.securityRevision,
          anchor: board.anchor,
        }
      : { state: 'withheld' };
  }
  if (scopeId === GLOBAL_CONTEXT) return { state: 'current', witness: GLOBAL_CONTEXT, securityRevision: '1' };
  const realm = await readRealm(dependencies, context.actor, scopeId, context);
  return realm
    ? {
        state: 'current',
        witness: JSON.stringify([realm.realmId, realm.visibility, realm.headRevisionId]),
        securityRevision: realm.headRevisionId,
      }
    : { state: 'withheld' };
}

type ReadingCardReactionTarget = Readonly<{ type: 'content.thread' | 'content.post'; id: string }>;

type ReadingCardActionSource = Readonly<{ threadId: string; postId?: string }>;

function selectedReferenceThreadId(reference: SelectedReadingCardReference): string {
  return reference.type === 'content.thread' ? reference.id : reference.threadId;
}

function sameSelectedReference(left: SelectedReadingCardReference, right: SelectedReadingCardReference): boolean {
  if (left.type !== right.type || left.id !== right.id || left.placeId !== right.placeId) return false;
  if (left.type === 'content.thread' && right.type === 'content.thread')
    return left.sourceRevisionId === right.sourceRevisionId && left.subjectId === right.subjectId;
  return (
    left.type === 'content.post' &&
    right.type === 'content.post' &&
    left.threadId === right.threadId &&
    left.threadRevisionId === right.threadRevisionId &&
    left.sourceRevisionId === right.sourceRevisionId
  );
}

/** Validate the raw selection before any native reads; exact duplicates collapse in first-seen order. */
export function normalizeSelectedReadingCardReferences(
  selected: readonly SelectedReadingCardReference[],
): readonly SelectedReadingCardReference[] {
  const invalid = () => new ProblemError('invalid_request');
  if (!Array.isArray(selected) || selected.length > READING_CARD_REFERENCE_LIMIT) throw invalid();
  const normalized: SelectedReadingCardReference[] = [];
  const byKey = new Map<string, SelectedReadingCardReference>();
  for (const reference of selected) {
    const threadId = selectedReferenceThreadId(reference);
    const threadRoute = routeOf(threadId);
    const placeRoute = routeOf(reference.placeId);
    const revisionRoutes = [
      reference.sourceRevisionId,
      ...(reference.type === 'content.post' ? [reference.threadRevisionId] : []),
    ]
      .filter((revision): revision is string => revision !== null)
      .map((revision) => routeOf(revision));
    if (
      threadRoute === null ||
      placeRoute === null ||
      revisionRoutes.some((revisionRoute) => revisionRoute !== threadRoute) ||
      (reference.type === 'content.post' && routeOf(reference.id) !== threadRoute) ||
      (reference.type === 'content.thread' &&
        reference.subjectId !== undefined &&
        routeOf(reference.subjectId) === null)
    )
      throw invalid();
    const key = `${reference.type}/${reference.id}`;
    const existing = byKey.get(key);
    if (existing) {
      if (!sameSelectedReference(existing, reference)) throw invalid();
      continue;
    }
    byKey.set(key, reference);
    normalized.push(Object.freeze({ ...reference }));
  }
  return Object.freeze(normalized);
}

/** A missing native total row is unknown coverage, not an exact zero. */
export function readingPageReactionCoverageState(
  targetIds: readonly string[],
  coveredTargetIds: ReadonlySet<string>,
): 'current' | 'unavailable' {
  return targetIds.every((id) => coveredTargetIds.has(id)) ? 'current' : 'unavailable';
}

function selectedCardUnavailable(error: unknown): boolean {
  return (
    classifyUnavailability(error) !== undefined ||
    (error instanceof ProblemError && error.code === 'dependency_unavailable')
  );
}

function sourceChanged(): ProblemError {
  return new ProblemError('dependency_unavailable', { detail: 'A selected reading source changed during hydration' });
}

async function readSelectedThread(
  dependencies: ReadingPageDependencies,
  threadId: string,
  subjectId: string | undefined,
  actor: Actor,
  deadline: number,
) {
  const thread = await readThread(dependencies, threadId, { actor, deadline });
  if (subjectId !== undefined && thread.value && !thread.value.subjectIds.includes(subjectId))
    return { ...thread, value: null };
  return thread;
}

function selectedAuthors(
  groups: ReadonlyMap<string, SelectedThreadSource>,
  posts: readonly SelectedPostSource[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const add = (id: string | undefined) => {
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  };
  for (const group of groups.values()) {
    if (group.state !== 'current') continue;
    add(group.authorId);
    add(group.openingAuthorId);
  }
  for (const post of posts) if (post.state === 'current') add(post.authorId);
  if (ids.length > READING_CARD_IDENTITY_LIMIT) throw new RangeError('Selected reading identity bound exceeded');
  return ids;
}

function selectedCardPreflight(
  references: readonly SelectedReadingCardReference[],
  actionRefs: readonly Readonly<{ type: ReadingReference['type']; id: string; sourceRevisionId?: string }>[],
  bindings: ViewerActionBindings | undefined,
  actor: Actor,
): void {
  const projections = bindings ? maxReferenceProjection(bindings, actionRefs) : [];
  const maxAuthors = Math.min(READING_CARD_IDENTITY_LIMIT, references.length * 3);
  const maxReactionTargets = Math.min(READING_CARD_ACTION_REFERENCE_LIMIT, references.length * 3);
  const envelope = {
    viewer: actor.kind === 'account' ? { kind: 'account', id: actor.accountId } : { kind: 'anonymous' },
    selected: references,
    authors: [],
    reactions: [],
    actions: projections,
    watch: [],
  };
  if (
    responseBytes(envelope) + maxAuthors * MAX_AUTHOR_DISPLAY_BYTES + maxReactionTargets * MAX_REACTION_BYTES >
    READING_CARD_ENVELOPE_BYTES
  )
    throw new ProblemError('content_too_large');
}

function selectedCardMaximumPreflight(
  references: readonly SelectedReadingCardReference[],
  bindings: ViewerActionBindings | undefined,
  actor: Actor,
): void {
  const threadCount = references.length;
  const postCount = references.length * 2;
  const possible = [
    ...Array.from({ length: threadCount }, (_, index) => ({
      type: 'content.thread' as const,
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    })),
    ...Array.from({ length: postCount }, (_, index) => ({
      type: 'content.post' as const,
      id: `00000000-0000-4000-8000-${String(index + 101).padStart(12, '0')}`,
      sourceRevisionId: `00000000-0000-4000-8000-${String(index + 201).padStart(12, '0')}`,
    })),
  ];
  const operations = bindings
    ? possible.map((reference) => ({
        ...reference,
        state: 'current' as const,
        operations: (bindings.get(reference.type) ?? []).map((binding) => ({
          action: binding.action,
          operationId: binding.operationId,
          state: 'sign_in_required' as const,
        })),
      }))
    : [];
  const maxAuthors = Math.min(READING_CARD_IDENTITY_LIMIT, references.length * 3);
  const maxReactionTargets = Math.min(READING_CARD_ACTION_REFERENCE_LIMIT, references.length * 3);
  const envelope = {
    viewer: actor.kind === 'account' ? { kind: 'account', id: actor.accountId } : { kind: 'anonymous' },
    selected: references,
    authors: [],
    reactions: [],
    actions: operations,
    watch: [],
  };
  if (
    responseBytes(envelope) + maxAuthors * MAX_AUTHOR_DISPLAY_BYTES + maxReactionTargets * MAX_REACTION_BYTES >
    READING_CARD_ENVELOPE_BYTES
  )
    throw new ProblemError('content_too_large');
}

/**
 * Select up to twenty exact thread/post cards, hydrate their shared personal state once, then let
 * the owner append its parent/Subject context before calling the returned final currentness seam.
 */
export async function createContentReadingCardBatch(
  dependencies: ReadingPageDependencies,
  selected: readonly SelectedReadingCardReference[],
  actor: Actor,
  deadline: number,
  options: Readonly<{
    /** Video comment cards display the opening Post's own votes. */
    openingPostReactionsOnly?: boolean;
    /** Native caller-owned disclosure; preparation and finish each get a fresh observation. */
    observeThreads?: (
      ids: readonly string[],
      context: ReadContext,
    ) => Promise<ReadonlyMap<string, Anchored<ThreadView | null>>>;
  }> = {},
): Promise<ContentReadingCardBatch> {
  const references = normalizeSelectedReadingCardReferences(selected);
  let actionRuntime: ReadingPageViewerActionRuntime | undefined;
  try {
    actionRuntime = dependencies.viewerActionRuntime?.();
  } catch (error) {
    if (!selectedCardUnavailable(error)) throw error;
  }
  selectedCardMaximumPreflight(references, actionRuntime?.bindings, actor);
  const groups = new Map<string, SelectedThreadSource>();
  for (const reference of references) {
    const threadId = selectedReferenceThreadId(reference);
    const subjectId = reference.type === 'content.thread' ? reference.subjectId : undefined;
    const expectedOpeningRevisionId =
      reference.type === 'content.thread' ? reference.sourceRevisionId : reference.threadRevisionId;
    const existing = groups.get(threadId);
    if (
      existing &&
      (existing.placeId !== reference.placeId ||
        existing.expectedOpeningRevisionId !== expectedOpeningRevisionId ||
        (existing.subjectId && subjectId && existing.subjectId !== subjectId))
    )
      throw new ProblemError('invalid_request');
    if (!existing)
      groups.set(threadId, {
        threadId,
        placeId: reference.placeId,
        expectedOpeningRevisionId,
        ...(subjectId ? { subjectId } : {}),
        state: 'withheld',
      });
    else if (subjectId && !existing.subjectId) existing.subjectId = subjectId;
  }

  const places = new Map<string, SelectedPlaceSource>();
  const context = { actor, deadline };
  const initialThreads = await options.observeThreads?.([...groups.keys()], context);
  for (const group of groups.values()) {
    const thread = initialThreads
      ? initialThreads.get(group.threadId)!
      : await readSelectedThread(dependencies, group.threadId, group.subjectId, actor, deadline);
    if (
      !thread.value ||
      thread.value.firstPost.availability === 'withheld' ||
      (thread.value.placeId !== group.placeId && thread.value.boardId !== group.placeId)
    )
      continue;
    let placeSource = places.get(group.placeId);
    if (!placeSource) {
      placeSource = await readSelectedPlace(dependencies, group.placeId, thread.value.placeId, context);
      places.set(group.placeId, placeSource);
    }
    if (placeSource.state !== 'current' || !placeSource.witness) continue;
    const opening = thread.value.firstPost;
    const openingRevisionId = 'revisionId' in opening ? opening.revisionId : null;
    if (group.expectedOpeningRevisionId !== openingRevisionId) throw sourceChanged();
    Object.assign(group, {
      state: 'current' as const,
      witness: threadWitness(thread.value),
      placeWitness: placeSource.witness,
      publicationPlaceId: thread.value.placeId,
      threadSecurityRevision: thread.value.securityRevision,
      placeSecurityRevision: placeSource.securityRevision,
      openingPostId: opening.id,
      openingRevisionId,
      openingSecurityRevision: 'securityRevision' in opening ? opening.securityRevision : null,
      threadState: thread.value.availability,
      openingState: opening.availability === 'erased' ? ('erased' as const) : ('available' as const),
      ...(thread.value.availability === 'available' ? { authorId: thread.value.authorId } : {}),
      ...(opening.availability === 'available' && 'authorId' in opening ? { openingAuthorId: opening.authorId } : {}),
    });
  }

  const postSources: SelectedPostSource[] = [];
  for (const reference of references) {
    if (reference.type !== 'content.post') continue;
    const group = groups.get(reference.threadId);
    if (!group || group.state !== 'current') {
      postSources.push({ reference, state: 'withheld' });
      continue;
    }
    const post = await readPost(dependencies, reference.threadId, reference.id, context);
    const entry = post.value;
    if (!entry || entry.availability === 'withheld' || entry.threadId !== reference.threadId) {
      postSources.push({ reference, state: 'withheld' });
      continue;
    }
    const revisionId = 'revisionId' in entry ? entry.revisionId : null;
    if (revisionId !== reference.sourceRevisionId) throw sourceChanged();
    if (group.publicationPlaceId !== reference.placeId && 'boardId' in entry && entry.boardId !== reference.placeId) {
      postSources.push({ reference, state: 'withheld' });
      continue;
    }
    const state = entry.availability === 'erased' ? 'erased' : 'current';
    postSources.push({
      reference,
      state,
      witness: readingPageEntryWitness(entry),
      revisionId,
      securityRevision: 'securityRevision' in entry ? entry.securityRevision : null,
      ...(state === 'current' && 'authorId' in entry ? { authorId: entry.authorId } : {}),
    });
  }

  const actionRefs: Array<{ type: ReadingReference['type']; id: string; sourceRevisionId?: string }> = [];
  const actionSources = new Map<string, ReadingCardActionSource>();
  const addAction = (
    type: ReadingReference['type'],
    id: string,
    source: ReadingCardActionSource,
    revisionId?: string | null,
  ) => {
    const key = `${type}/${id}`;
    if (actionSources.has(key)) return;
    const reference = { type, id, ...(revisionId ? { sourceRevisionId: revisionId } : {}) };
    actionRefs.push(reference);
    actionSources.set(key, source);
  };
  const reactionTargets: ReadingCardReactionTarget[] = [];
  const reactionTargetByKey = new Map<string, ReadingCardReactionTarget>();
  const addReaction = (type: ReadingCardReactionTarget['type'], id: string) => {
    const key = `${type}/${id}`;
    if (!reactionTargetByKey.has(key)) {
      const target = { type, id };
      reactionTargetByKey.set(key, target);
      reactionTargets.push(target);
    }
  };
  for (const group of groups.values()) {
    if (group.state !== 'current') continue;
    addAction('content.thread', group.threadId, { threadId: group.threadId });
    if (!options.openingPostReactionsOnly) addReaction('content.thread', group.threadId);
    if (group.openingPostId && group.openingState === 'available' && group.openingRevisionId) {
      addAction(
        'content.post',
        group.openingPostId,
        { threadId: group.threadId, postId: group.openingPostId },
        group.openingRevisionId,
      );
      addReaction('content.post', group.openingPostId);
    }
  }
  for (const post of postSources) {
    if (post.state !== 'current' || !post.revisionId) continue;
    addAction(
      'content.post',
      post.reference.id,
      { threadId: post.reference.threadId, postId: post.reference.id },
      post.revisionId,
    );
    addReaction('content.post', post.reference.id);
  }
  if (actionRefs.length > READING_CARD_ACTION_REFERENCE_LIMIT) throw new ProblemError('dependency_unavailable');

  const catalogueReady =
    !!actionRuntime &&
    actionRefs.every((reference) => actionRuntime!.resources.has(reference.type)) &&
    guestCatalogueReady(actor, actionRuntime.bindings, actionRuntime.guestSecurity, actionRefs);
  selectedCardPreflight(references, actionRefs, actionRuntime?.bindings, actor);

  const identityIds = selectedAuthors(groups, postSources);
  let authorState: 'current' | 'unavailable' = 'current';
  let authorValues: AuthorView[] = [];
  if (identityIds.length) {
    try {
      const summaries = await readAccountDiscoverySummaries(
        { pool: dependencies.pool, routeKey: dependencies.routeKey, access: dependencies.access, actor, deadline },
        identityIds,
      );
      authorValues = identityAuthors(identityIds, summaries);
      if (authorValues.some((author) => responseBytes(author) > MAX_AUTHOR_DISPLAY_BYTES))
        throw new ProblemError('dependency_unavailable');
    } catch (error) {
      if (!selectedCardUnavailable(error)) throw error;
      authorState = 'unavailable';
      authorValues = [];
    }
  }

  let reactionState: 'current' | 'unavailable' = 'current';
  let reactionValues: SelectedReadingCardReaction[] = [];
  let reactionsAsOf: Readonly<{ epoch: number; position: string }> | null = null;
  if (reactionTargets.length) {
    try {
      const personalized = await withViewerReactions(
        dependencies, actor, reactionTargets,
        (target) => target.type === 'content.thread' ? 'thread' : 'post',
        deadline,
      );
      const counted = await withReactionCountsAndCoverage(dependencies, personalized, deadline);
      const covered = new Set(counted.targetFreshness.map((target) => target.id));
      reactionState = readingPageReactionCoverageState(
        reactionTargets.map((target) => target.id),
        covered,
      );
      if (reactionState === 'current' || options.openingPostReactionsOnly) {
        reactionsAsOf = counted.reactionsAsOf;
        reactionValues = reactionTargets.map((target, index) => {
          const value = counted.items[index]!;
          const counts = 'reactions' in value ? value.reactions : undefined;
          const viewerSelection = 'viewerReaction' in value ? value.viewerReaction : undefined;
          const current = covered.has(target.id);
          return {
            ...target,
            state: current ? 'current' : 'unavailable',
            ...(current && counts ? { counts } : {}),
            ...(viewerSelection === undefined ? {} : { viewerSelection }),
          };
        });
      }
    } catch (error) {
      if (!selectedCardUnavailable(error)) throw error;
      reactionState = 'unavailable';
      reactionValues = [];
      reactionsAsOf = null;
    }
  }
  if (reactionState === 'unavailable' && !reactionValues.length) {
    reactionValues = reactionTargets.map((target) => ({ ...target, state: 'unavailable' as const }));
    reactionsAsOf = null;
  }

  const observeWatches = async (previous?: ReadonlyMap<string, ReadingWatchState>, anchors?: AnchoredPosition[]) => {
    const result = new Map<string, ReadingWatchState>();
    const pending: SelectedThreadSource[] = [];
    for (const group of groups.values()) {
      if (group.state !== 'current') continue;
      const before = previous?.get(group.threadId);
      if (actor.kind === 'anonymous') result.set(group.threadId, { state: 'sign_in_required' });
      else if (before && before.state !== 'current') result.set(group.threadId, before);
      else pending.push(group);
    }
    const first = pending[0];
    if (!first) return result;
    const unavailable = { state: 'unavailable' as const, retryable: true as const };
    const record = (id: string, observed: Awaited<ReturnType<typeof readThreadWatchState>>) => {
      anchors?.push(observed.anchor);
      const before = previous?.get(id);
      result.set(
        id,
        before?.state === 'current' && before.watching !== observed.watching
          ? unavailable
          : { state: 'current', watching: observed.watching },
      );
    };
    // Only the mounted, single-Subject interval supplies this exact scope.
    // Community unions, parent Post cards and direct watches retain point reads.
    if (
      options.observeThreads &&
      pending.length > 1 &&
      first.subjectId &&
      references.every(
        (reference) =>
          reference.type === 'content.thread' &&
          reference.subjectId === first.subjectId &&
          reference.placeId === first.placeId,
      )
    ) {
      let current: Awaited<ReturnType<typeof readSubjectThreadWatchStates>>;
      try {
        current = await readSubjectThreadWatchStates(
          dependencies,
          actor,
          first.subjectId,
          first.placeId,
          pending.map(({ threadId }) => threadId),
          deadline,
        );
      } catch (error) {
        if (!(error instanceof ContentNotFoundError) && !selectedCardUnavailable(error)) throw error;
        for (const { threadId } of pending) result.set(threadId, unavailable);
        return result;
      }
      for (const group of pending) {
        const observed = current.get(group.threadId);
        if (!observed) {
          group.state = 'withheld';
          continue;
        }
        if (threadWitness(observed.thread) !== group.witness) throw sourceChanged();
        record(group.threadId, observed);
      }
      return result;
    }
    for (const { threadId } of pending) {
      try {
        record(threadId, await readThreadWatchState(dependencies, actor, threadId, deadline));
      } catch (error) {
        if (!(error instanceof ContentNotFoundError) && !selectedCardUnavailable(error)) throw error;
        result.set(threadId, unavailable);
      }
    }
    return result;
  };
  const initialWatch = await observeWatches();

  let actionState: 'current' | 'unavailable' = catalogueReady ? 'current' : 'unavailable';
  let actionResults: Awaited<ReturnType<typeof readViewerActions>>['resources'] = [];
  if (catalogueReady && actionRefs.length) {
    try {
      const result = await readViewerActions(
        { pool: dependencies.pool, ...actionRuntime! },
        actor,
        actionRefs,
        deadline,
      );
      actionResults = result.resources;
    } catch (error) {
      if (!(error instanceof ProblemError) || error.code !== 'dependency_unavailable') throw error;
      actionState = 'unavailable';
    }
  }

  let finishPromise: Promise<SelectedReadingCardBatchResult> | undefined;
  return {
    selected: references,
    finish() {
      return (finishPromise ??= (async () => {
        const finalPlaces = new Map<string, SelectedPlaceSource>();
        const finalAnchors: AnchoredPosition[] = [];
        const finalThreads = await options.observeThreads?.(
          [...groups.values()].filter((group) => group.state === 'current').map((group) => group.threadId),
          context,
        );
        for (const group of groups.values()) {
          if (group.state !== 'current') continue;
          const thread = finalThreads
            ? finalThreads.get(group.threadId)!
            : await readSelectedThread(dependencies, group.threadId, group.subjectId, actor, deadline);
          if (
            !thread.value ||
            thread.value.firstPost.availability === 'withheld' ||
            (thread.value.placeId !== group.placeId && thread.value.boardId !== group.placeId)
          ) {
            group.state = 'withheld';
            continue;
          }
          if (threadWitness(thread.value) !== group.witness) throw sourceChanged();
          finalAnchors.push(thread.anchor);
        }
        for (const group of groups.values()) {
          if (group.state !== 'current' || finalPlaces.has(group.placeId)) continue;
          const observed = await readSelectedPlace(dependencies, group.placeId, group.publicationPlaceId!, context);
          finalPlaces.set(group.placeId, observed);
          if (observed.anchor) finalAnchors.push(observed.anchor);
          if (observed.state === 'current' && observed.witness !== group.placeWitness) throw sourceChanged();
          if (observed.state === 'withheld')
            for (const related of groups.values()) if (related.placeId === group.placeId) related.state = 'withheld';
        }

        for (const post of postSources) {
          if (post.state === 'withheld') continue;
          const group = groups.get(post.reference.threadId);
          if (!group || group.state !== 'current') {
            post.state = 'withheld';
            continue;
          }
          const current = await readPost(dependencies, post.reference.threadId, post.reference.id, context);
          if (!current.value || current.value.availability === 'withheld') {
            post.state = 'withheld';
            continue;
          }
          if (readingPageEntryWitness(current.value) !== post.witness) throw sourceChanged();
          finalAnchors.push(current.anchor);
        }

        const finalWatch = await observeWatches(initialWatch, finalAnchors);

        const resourceCurrent = (source: ReadingCardActionSource) => {
          const group = groups.get(source.threadId);
          if (!group || group.state !== 'current') return false;
          if (!source.postId) return true;
          const post = postSources.find((item) => item.reference.id === source.postId);
          if (post) return post.state === 'current';
          return group.openingPostId === source.postId && group.openingState === 'available';
        };
        const visibleActionRefs: typeof actionRefs = [];
        const withheldActionRefs: ReadingReference[] = [];
        for (const reference of actionRefs) {
          const source = actionSources.get(`${reference.type}/${reference.id}`)!;
          if (resourceCurrent(source)) visibleActionRefs.push(reference);
          else withheldActionRefs.push({ ...reference, state: 'withheld', operations: [] });
        }
        let projectedActions: ReadingReference[] = [];
        if (actionState === 'current' && actionRuntime && catalogueReady) {
          const policy = await readReplyClosures(
            dependencies,
            visibleActionRefs.flatMap((ref) => (ref.type === 'content.thread' ? [ref.id] : [])),
            deadline,
          );
          finalAnchors.push(...policy.anchors);
          const visible = projectedReferences(
            actor,
            actionRuntime.bindings,
            actionRuntime.guestSecurity,
            visibleActionRefs,
            actionResults,
            finalWatch,
            policy.closed,
          );
          projectedActions = [...visible, ...withheldActionRefs];
        }

        const currentAuthors = new Set<string>();
        const currentReactionKeys = new Set<string>();
        for (const group of groups.values()) {
          if (group.state !== 'current') continue;
          if (group.authorId) currentAuthors.add(group.authorId);
          if (group.openingAuthorId) currentAuthors.add(group.openingAuthorId);
          currentReactionKeys.add(`content.thread/${group.threadId}`);
          if (group.openingPostId && group.openingState === 'available')
            currentReactionKeys.add(`content.post/${group.openingPostId}`);
        }
        for (const post of postSources) {
          if (post.state !== 'current') continue;
          if (post.authorId) currentAuthors.add(post.authorId);
          currentReactionKeys.add(`content.post/${post.reference.id}`);
        }
        const visibleAuthors = authorValues.filter((author) => currentAuthors.has(author.id));
        const visibleReactions = reactionValues.filter((item) => currentReactionKeys.has(`${item.type}/${item.id}`));
        const replyFor = (threadId: string, sourceCurrent: boolean): ReplyState => {
          if (!sourceCurrent) return 'withheld';
          if (actionState !== 'current') return 'unavailable';
          const reference = projectedActions.find((item) => item.type === 'content.thread' && item.id === threadId);
          if (!reference) return 'unavailable';
          if (reference.state === 'withheld') return 'withheld';
          return (
            (reference.operations.find((operation) => operation.operationId === 'post.create')?.state as
              | ReplyState
              | undefined) ?? 'unavailable'
          );
        };
        const selectedResults = references.map<SelectedReadingCardBatchResult['selected'][number]>((reference) => {
          const threadId = selectedReferenceThreadId(reference);
          const group = groups.get(threadId);
          if (!group || group.state !== 'current')
            return { reference, state: 'withheld' as const, reply: { state: 'withheld' as const } };
          const post =
            reference.type === 'content.post'
              ? postSources.find((item) => item.reference.id === reference.id)
              : undefined;
          if (post?.state === 'withheld')
            return { reference, state: 'withheld' as const, reply: { state: 'withheld' as const } };
          const sourceRevisionId =
            reference.type === 'content.thread' ? (group.openingRevisionId ?? null) : (post?.revisionId ?? null);
          const state =
            reference.type === 'content.post'
              ? (post?.state ?? 'withheld')
              : group.threadState === 'erased' || group.openingState === 'erased'
                ? 'erased'
                : 'current';
          return {
            reference,
            state,
            reply: { state: replyFor(threadId, state !== 'erased') },
            source: {
              threadId,
              placeId: reference.placeId,
              sourceRevisionId,
              threadSecurityRevision: group.threadSecurityRevision!,
              sourceSecurityRevision:
                reference.type === 'content.post'
                  ? (post?.securityRevision ?? null)
                  : (group.openingSecurityRevision ?? null),
              placeSecurityRevision: finalPlaces.get(group.placeId)?.securityRevision ?? group.placeSecurityRevision!,
            },
          };
        });
        const watchItems = [...groups.values()]
          .filter((group) => group.state === 'current')
          .map((group) => {
            const value = finalWatch.get(group.threadId) ?? { state: 'unavailable' as const, retryable: true as const };
            return {
              threadId: group.threadId,
              state: value.state,
              ...('watching' in value ? { watching: value.watching } : {}),
            };
          });
        const watchState = watchItems.some((item) => item.state === 'unavailable')
          ? 'unavailable'
          : actor.kind === 'anonymous' && watchItems.length > 0
            ? 'sign_in_required'
            : 'current';
        const result: SelectedReadingCardBatchResult = {
          viewer: actor.kind === 'account' ? { kind: 'account', id: actor.accountId } : { kind: 'anonymous' },
          selected: selectedResults,
          authors: { state: authorState, retryable: authorState === 'unavailable', items: visibleAuthors },
          reactions: {
            state: reactionState,
            retryable: reactionState === 'unavailable',
            items: visibleReactions,
            reactionsAsOf,
          },
          actions: {
            state: actionState,
            retryable: actionState === 'unavailable',
            references: actionState === 'current' ? projectedActions : [],
          },
          watch: { state: watchState, retryable: watchState === 'unavailable', items: watchItems },
          currentness: {
            source: 'current',
            place: 'current',
            reactions: reactionState,
            authors: authorState,
            actions: actionState,
            watch: watchState,
          },
          anchors: finalAnchors,
        };
        if (responseBytes(result) > READING_CARD_ENVELOPE_BYTES) throw new ProblemError('content_too_large');
        return result;
      })());
    },
  };
}

/** Opening consumes one list slot only on the first page; continuations are already past it. */
export function readingPageRawLimit(cursor?: string): number {
  return cursor === undefined ? RAW_REPLY_PAGE_LIMIT : READING_PAGE_REPLY_LIMIT;
}

/** One disclosed opening plus the next raw native reply interval, with bounded personal state. */
/** Read the policy revision used by activity and controls after native Thread disclosure. */
async function observeReadingPolicy(dependencies: ReadingPageDependencies, thread: ThreadView, deadline: number) {
  return snapshot(dependencies, thread.boardId, { deadline }, (client) =>
    nativeSourceQuery(client, readAnswerPolicy, { route: routeOf(thread.boardId)!, board_id: thread.boardId }),
  );
}

export async function readContentReadingPage(
  dependencies: ReadingPageDependencies,
  threadId: string,
  actor: Actor,
  deadline: number,
  cursor?: string,
  sort?: 'new',
) {
  let erasure: AuthorErasureAdmission | undefined;
  const context = { actor, deadline };
  const prepare = () =>
    prepareThreadPostPage(
      dependencies,
      threadId,
      context,
      cursor,
      sort ? READING_PAGE_REPLY_LIMIT : readingPageRawLimit(cursor),
      sort,
    );
  const open = () =>
    actor.kind === 'account'
      ? withThreadReadAdmission(async () => {
          erasure = await readAuthorErasureAdmission(dependencies, threadId, { actor, deadline });
        }, prepare)
      : prepare();
  const firstThread = await open();
  if (firstThread.value.firstPost.availability === 'withheld') throw new ContentNotFoundError();
  const firstPolicy = await observeReadingPolicy(dependencies, firstThread.value, deadline);
  const selected = await readReplyPage(firstThread);
  const thread = firstThread.value;
  const replies = selected.replies;
  requireSelectedLimit(thread, replies);
  const firstWindow = threadPostSelectionWitness(selected.page);
  const identityIds = authorIds(thread.firstPost, replies);
  const actionRefs = [
    { type: 'content.thread' as const, id: thread.id },
    ...[thread.firstPost, ...replies]
      .filter((entry) => entry.availability !== 'withheld' && 'revisionId' in entry)
      .map((entry) => ({ type: 'content.post' as const, id: entry.id, sourceRevisionId: entry.revisionId })),
  ];
  if (actionRefs.length > READING_PAGE_REFERENCE_LIMIT)
    throw new ProblemError('dependency_unavailable', { detail: 'The reading page reference bound was exceeded' });

  const reactionTargets: (ThreadView | PostEntry)[] = [
    thread,
    ...[thread.firstPost, ...replies].filter((entry) => entry.availability === 'available'),
  ];
  if (reactionTargets.length > READING_PAGE_REFERENCE_LIMIT)
    throw new ProblemError('dependency_unavailable', { detail: 'The reading page reaction bound was exceeded' });
  let actionRuntime: ReadingPageViewerActionRuntime | undefined;
  try {
    actionRuntime = dependencies.viewerActionRuntime?.();
  } catch (error) {
    if (
      classifyUnavailability(error) === undefined &&
      !(error instanceof ProblemError && error.code === 'dependency_unavailable')
    )
      throw error;
  }
  let actionState: 'current' | 'unavailable' = 'current';
  let projected: ReadingReference[] = [];
  let replyState: 'available' | 'sign_in_required' | 'denied' | 'withheld' | 'unavailable' = 'unavailable';
  const catalogueReady =
    !!actionRuntime &&
    actionRefs.every((reference) => actionRuntime.resources.has(reference.type)) &&
    guestCatalogueReady(actor, actionRuntime.bindings, actionRuntime.guestSecurity, actionRefs);
  const maxReferences =
    actionRuntime && catalogueReady ? maxReferenceProjection(actionRuntime.bindings, actionRefs) : [];
  const openingAuthor =
    actor.kind === 'account' &&
    actor.requestedBy === null &&
    thread.kind === 'discussion' &&
    thread.visibility === 'published' &&
    thread.firstPost.availability === 'available' &&
    thread.firstPost.visibility === 'published' &&
    thread.firstPost.authorId === actor.accountId &&
    thread.authorId === actor.accountId
      ? actor.accountId
      : null;
  const boundedEnvelope = {
    ...(openingAuthor
      ? { openingReferences: { revisionId: threadId, primarySubjectId: threadId } }
      : {}),
    target: {
      threadId,
      boardId: thread.boardId,
      boardSecurityRevision: firstPolicy.value?.security_revision ?? thread.securityRevision,
    },
    viewer:
      actor.kind === 'account' ? { kind: 'account' as const, id: actor.accountId } : { kind: 'anonymous' as const },
    query: { cursor: cursor ?? null, limit: READING_PAGE_REPLY_LIMIT as typeof READING_PAGE_REPLY_LIMIT },
    thread,
    replies: { items: replies.map((entry) => safeEntry(entry as EntryWithReaction)), next: selected.page.nextCursor },
    authors: { state: 'current' as const, retryable: false, items: [] as ReadingPageAuthor[] },
    actions: {
      state: actionRuntime && catalogueReady ? ('current' as const) : ('unavailable' as const),
      retryable: !(actionRuntime && catalogueReady),
      references: maxReferences,
      reply: { state: actionRuntime && catalogueReady ? ('sign_in_required' as const) : ('unavailable' as const) },
    },
    watch: { state: 'unavailable' as const, retryable: true as const },
    conversationActivity: {
      state: 'current' as const,
      cohort: 'public' as const,
      count: { kind: 'lower-bound' as const, value: Number.MAX_SAFE_INTEGER },
      lastActivityAt: '9999-12-31T23:59:59.999999Z',
    },
    slowMode: { state: 'unavailable' as const, retryable: true as const },
    currentness: {
      source: 'current' as const,
      place: 'current' as const,
      reactions: 'current' as const,
      authors: 'current' as const,
      actions: actionRuntime && catalogueReady ? ('current' as const) : ('unavailable' as const),
      watch: 'unavailable' as const,
      slowMode: 'unavailable' as const,
    },
    reactionsAsOf: null,
    ...(erasure ? { authorErasure: { authorId: erasure.authorId, mayErase: erasure.mayErase } } : {}),
  };
  if (
    identityIds.length > READING_PAGE_IDENTITY_LIMIT ||
    responseBytes(boundedEnvelope) + identityIds.length * MAX_AUTHOR_DISPLAY_BYTES + MAX_REACTION_BYTES >
      READING_PAGE_RESPONSE_BYTES()
  )
    throw new ProblemError('content_too_large');
  if (!(actionRuntime && catalogueReady)) actionState = 'unavailable';

  // The selected page closed its Thread after the last Post check. Keep only the
  // synchronous envelope checks between that disclosure and the first private point.
  let watch:
    | { state: 'current'; watching: boolean }
    | { state: 'sign_in_required' }
    | { state: 'unavailable'; retryable: true };
  let watchAnchor: AnchoredPosition | undefined;
  const readOwnWatch = async (anchor: AnchoredPosition) => {
    if (actor.kind !== 'account') throw new ProblemError('forbidden');
    const point = ownThreadWatchPoint(actor, threadId);
    const result = await withReadConnection(dependencies.pool, deadline, ({ client }) => client.query(...point));
    watchAnchor = anchor;
    return result.rowCount === 1;
  };
  if (actor.kind === 'anonymous') watch = { state: 'sign_in_required' };
  else {
    try {
      watch = { state: 'current', watching: await readOwnWatch(selected.page.anchor) };
    } catch (error) {
      if (classifyUnavailability(error) === undefined) throw error;
      watch = { state: 'unavailable', retryable: true };
    }
  }

  const activity = await selectReadingPageActivity(
    firstWindow?.fullOpening
      ? createDiscussionOpeningActivityBatch(dependencies.pool)
      : createConversationActivityBatch(dependencies.pool),
    {
      threadId: thread.id,
      boardId: thread.boardId,
      threadSecurityRevision: thread.securityRevision,
      boardSecurityRevision: firstPolicy.value?.security_revision ?? thread.securityRevision,
      realmId: thread.placeId === GLOBAL_CONTEXT ? null : thread.placeId,
    },
    deadline,
  );
  const mentions = await readReadingPageMentions(dependencies.pool, [thread.firstPost, ...replies], deadline);
  const reviewContextPreparation = await prepareReadingPageReviewContext(dependencies, thread, replies, {
    actor,
    deadline,
  });

  let authors: ReadingPageAuthor[] = [];
  let authorState: 'current' | 'unavailable' = 'current';
  if (identityIds.length) {
    try {
      const summaries = await readAccountDiscoverySummaries(
        { pool: dependencies.pool, routeKey: dependencies.routeKey, access: dependencies.access, actor, deadline },
        identityIds,
      );
      authors = await readingPageAuthors(dependencies.pool, identityIds, summaries, deadline);
      if (authors.some((author) => responseBytes(author) > MAX_AUTHOR_DISPLAY_BYTES))
        throw new ProblemError('dependency_unavailable', {
          detail: 'An account summary exceeded its bounded projection',
        });
    } catch (error) {
      if (
        classifyUnavailability(error) === undefined &&
        !(error instanceof ProblemError && error.code === 'dependency_unavailable')
      )
        throw error;
      authorState = 'unavailable';
      authors = [];
    }
  }

  let slowMode:
    | ({ state: 'current' } & Awaited<ReturnType<typeof readBoardSlowMode>>)
    | { state: 'unavailable'; retryable: true };
  try {
    slowMode = {
      state: 'current',
      ...(await readBoardSlowMode(dependencies, actor, thread.boardId, thread.placeId, deadline)),
    };
  } catch (error) {
    if (classifyUnavailability(error) === undefined && !(error instanceof BoardSlowAdmissionUnavailableError))
      throw error;
    slowMode = { state: 'unavailable', retryable: true };
  }

  let actionResults: Awaited<ReturnType<typeof readViewerActions>>['resources'] = [];
  if (actionRuntime && catalogueReady) {
    try {
      const resources =
        firstWindow?.fullOpening && !hasQueryAccounting(dependencies.pool)
          ? discussionActionResources(actionRuntime.resources, thread.id, actionRefs.slice(1))
          : actionRuntime.resources;
      const results = await readViewerActions(
        { pool: dependencies.pool, ...actionRuntime, resources },
        actor,
        actionRefs,
        deadline,
      );
      actionResults = results.resources;
    } catch (error) {
      if (!(error instanceof ProblemError) || error.code !== 'dependency_unavailable') throw error;
      actionState = 'unavailable';
    }
  }

  let reactionState: 'current' | 'unavailable' = 'current';
  let reactionsAsOf: Readonly<{ epoch: number; position: string }> | null = null;
  let observedReactions: readonly ((ThreadView | PostEntry) & ReadingReactionFields)[] = [];
  try {
    const personalized = await withViewerReactions(
      dependencies, actor, reactionTargets,
      (target) => 'firstPost' in target ? 'thread' : 'post',
      deadline,
    );
    // A confirmed private slot is usable before the first public count exists.
    // Only complete coverage may add totals to this page.
    observedReactions = personalized;
    const counted = await withReactionCountsAndCoverage(dependencies, personalized, deadline);
    if (
      readingPageReactionCoverageState(
        reactionTargets.map((target) => target.id),
        new Set(counted.targetFreshness.map((target) => target.id)),
      ) === 'current'
    ) {
      observedReactions = counted.items;
      reactionsAsOf = counted.reactionsAsOf;
    } else {
      reactionState = 'unavailable';
    }
  } catch (error) {
    if (!selectedCardUnavailable(error)) throw error;
    reactionState = 'unavailable';
  }
  const reactionsById = new Map(observedReactions.map((entry) => [entry.id, entry]));
  const countedThread = (reactionsById.get(thread.id) as (ThreadView & ReadingReactionFields) | undefined) ?? thread;
  const opening = (reactionsById.get(thread.firstPost.id) ?? thread.firstPost) as EntryWithReaction;
  if (opening.availability === 'withheld') throw new ContentNotFoundError();
  const countedReplies = replies.map((entry) => (reactionsById.get(entry.id) ?? entry) as EntryWithReaction);
  const displayThread = { ...countedThread, firstPost: opening };

  const reviewContext = await reviewContextPreparation.finish();
  const selection = reviewContext && ownReviewSelection(thread.firstPost);
  let themes;
  if (selection) {
    try {
      themes = await disclosedReviewSelection({ ...dependencies, actor, deadline }, selection);
    } catch (error) {
      if (!selectedCardUnavailable(error)) throw error;
    }
  }
  const confirmedActivity = await activity.confirm();
  const documentMedia = await readReadingPageDocumentMedia(
    dependencies,
    actor,
    threadId,
    [thread.firstPost, ...replies],
    deadline,
  );
  const openingState =
    thread.kind === 'discussion' && thread.firstPost.availability === 'available'
      ? await snapshot(dependencies, thread.id, { deadline }, (client) =>
          nativeSourceQuery(client, readOpening, { route: thread.route, thread_id: thread.id, author_id: openingAuthor }),
        )
      : undefined;
  const finalThread = await open();
  if (finalThread.value.firstPost.availability === 'withheld') throw new ContentNotFoundError();
  // Probe directly after fresh disclosure. A signed opening can perform
  // erasure admission next, before the Post selection closes the Thread.
  if (actor.kind === 'account' && watch.state === 'current') {
    try {
      if ((await readOwnWatch(finalThread.anchor)) !== watch.watching)
        watch = { state: 'unavailable', retryable: true };
    } catch (error) {
      if (classifyUnavailability(error) === undefined) throw error;
      watch = { state: 'unavailable', retryable: true };
    }
  }
  const finalSelection = await readReplyPage(finalThread);
  const finalPolicy = await observeReadingPolicy(dependencies, finalThread.value, deadline);
  const finalWindow = threadPostSelectionWitness(finalSelection.page);
  const nextAppeared =
    firstWindow?.fullOpening &&
    finalWindow?.fullOpening &&
    selected.page.nextCursor === null &&
    finalSelection.page.nextCursor !== null;
  if (
    threadWitness(thread) !== threadWitness(finalThread.value) ||
    JSON.stringify(firstPolicy.value) !== JSON.stringify(finalPolicy.value) ||
    !firstWindow ||
    firstWindow.interval !== finalWindow?.interval ||
    (!nextAppeared && (selected.page.nextCursor === null) !== (finalSelection.page.nextCursor === null)) ||
    replyWitness(replies) !== replyWitness(finalSelection.replies)
  )
    throw new ProblemError('dependency_unavailable', { detail: 'The reading page changed during hydration' });

  if (slowMode.state === 'current') {
    try {
      const finalSlowMode = await readBoardSlowMode(dependencies, actor, thread.boardId, thread.placeId, deadline);
      slowMode = sameAdmission(slowMode, finalSlowMode)
        ? { state: 'current', ...finalSlowMode }
        : { state: 'unavailable', retryable: true };
    } catch (error) {
      if (classifyUnavailability(error) === undefined && !(error instanceof BoardSlowAdmissionUnavailableError))
        throw error;
      slowMode = { state: 'unavailable', retryable: true };
    }
  }

  const replyPolicy = await readReplyClosures(dependencies, thread.kind === 'discussion' ? [threadId] : [], deadline);
  if (actionRuntime && actionState === 'current') {
    projected = projectedReferences(
      actor,
      actionRuntime.bindings,
      actionRuntime.guestSecurity,
      actionRefs,
      actionResults,
      watch,
      replyPolicy.closed,
    );
    const replyReference = projected.find(
      (reference) => reference.type === 'content.thread' && reference.id === thread.id,
    );
    const mountedReply = replyReference?.operations.find((operation) => operation.operationId === 'post.create');
    replyState =
      replyReference?.state === 'withheld'
        ? 'withheld'
        : ((mountedReply?.state as typeof replyState | undefined) ?? 'unavailable');
  } else {
    projected = [];
    replyState = 'unavailable';
  }

  const eligible =
    finalThread.value.kind === 'discussion' &&
    !finalThread.value.comment &&
    (finalPolicy.value?.realm_id ?? GLOBAL_CONTEXT) === finalThread.value.placeId &&
    allowsAnswer(finalPolicy.value?.answer_mode, finalThread.value.question);
  const answer =
    eligible &&
    (await readAcceptedAnswerPreview(dependencies, finalThread.value, actor, deadline).catch((error) => {
      if (
        error instanceof ContentNotFoundError ||
        (error instanceof ProblemError && (error.code === 'not_found' || error.code === 'forbidden')) ||
        selectedCardUnavailable(error)
      )
        return null;
      throw error;
    }));
  const candidate = finalThread.value;
  const binding = openingState?.value;
  // Only the current author can distinguish a fixed primary from an ordinary first link.
  // An omitted observation must never be interpreted as permission to replace every link.
  const openingReferences =
    openingAuthor &&
    binding?.revision_id &&
    candidate.firstPost.availability === 'available' &&
    binding.revision_id === candidate.firstPost.revisionId &&
    (binding.primary_subject_id === null || binding.primary_subject_id === candidate.subjectIds[0])
      ? { revisionId: binding.revision_id, primarySubjectId: binding.primary_subject_id }
      : undefined;
  const answerSelectionEnabled =
    eligible &&
    actor.kind === 'account' &&
    candidate.kind === 'discussion' &&
    candidate.availability === 'available' &&
    (candidate.visibility === 'published' || candidate.visibility === 'protected') &&
    candidate.firstPost.availability === 'available' &&
    (candidate.firstPost.visibility === 'published' || candidate.firstPost.visibility === 'protected');
  const output: Static<ReturnType<typeof ReadingPageResponseSchema>> = {
    target: {
      threadId,
      boardId: thread.boardId,
      boardSecurityRevision: finalPolicy.value?.security_revision ?? finalThread.value.securityRevision,
    },
    viewer:
      actor.kind === 'account' ? { kind: 'account' as const, id: actor.accountId } : { kind: 'anonymous' as const },
    query: { cursor: cursor ?? null, limit: READING_PAGE_REPLY_LIMIT as typeof READING_PAGE_REPLY_LIMIT },
    thread: displayThread,
    conversationActivity: confirmedActivity.value,
    documentMedia,
    replies: {
      items: countedReplies.map(safeEntry),
      next: nextAppeared ? finalSelection.page.nextCursor : selected.page.nextCursor,
    },
    authors: { state: authorState, retryable: authorState === 'unavailable', items: authors },
    mentions,
    actions: {
      state: actionState,
      retryable: actionState === 'unavailable',
      references: projected,
      reply: { state: replyState },
    },
    watch,
    slowMode,
    currentness: {
      source: 'current' as const,
      place: 'current' as const,
      reactions: reactionState,
      authors: authorState,
      actions: actionState,
      watch: watch.state,
      slowMode: slowMode.state,
    },
    reactionsAsOf,
    ...(binding?.has_poll && candidate.firstPost.availability === 'available' ? { hasPoll: true as const } : {}),
    ...(openingReferences ? { openingReferences } : {}),
    ...(answerSelectionEnabled ? { answerSelectionEnabled: true as const } : {}),
    ...(answer ? { acceptedAnswer: answer.value } : {}),
    ...(reviewContext
      ? {
          reviewContext: {
            ...reviewContext,
            ...(themes && ownReviewSelection(finalThread.value.firstPost) ? { themes } : {}),
          },
        }
      : {}),
    ...(erasure ? { authorErasure: { authorId: erasure.authorId, mayErase: erasure.mayErase } } : {}),
  };
  if (responseBytes(output) > READING_PAGE_RESPONSE_BYTES()) throw new ProblemError('content_too_large');
  return {
    value: output,
    anchors: [
      finalThread.anchor,
      finalSelection.page.anchor,
      finalPolicy.anchor,
      ...replyPolicy.anchors,
      ...confirmedActivity.anchors,
      ...(openingState && (binding?.has_poll || openingReferences) ? [openingState.anchor] : []),
      ...(answer ? [answer.anchor] : []),
      ...(watchAnchor ? [watchAnchor] : []),
    ],
  };
}
