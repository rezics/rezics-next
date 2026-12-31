import type { ResourceReader } from '../resource/reader.ts';
import { REACTION_TARGET_FAMILIES, type ReactionTarget } from './reaction-resource.ts';
import { reserveIngressBody } from '../http/body.ts';
import type { BookReviewStarBand } from '@rezics/composition';
import { languageRanges } from '@rezics/definitions/language';
import { memoizedValue } from '../memoized.ts';
import { contentValidator } from './schema-validation.ts';
import { readAuthorErasureAdmission, type AuthorErasureAdmission } from './author-erasure-admission.ts';
import { readEditionSourceIdentity } from './edition-reads.ts';
import { readNativeModerationDirectory, type ModerationDirectoryDependencies } from './moderation-directory.ts';
import {
  ModerationDirectoryPageSchema,
  ModerationDirectoryQuerySchema,
  moderationDirectoryPageIssues,
} from './moderation-directory-schemas.ts';
import { locateThreadPost } from './post-location.ts';
import { listDiscussionViews, changeDiscussionView } from './discussion-views.ts';
import { discussionViewSchemas } from './discussion-view-schemas.ts';
import { readDiscussionLists, setDiscussionList } from './discussion-lists.ts';
import { discussionListSchemas } from './discussion-list-schemas.ts';
import { locateReplyTail } from './reply-tail.ts';
import {
  FRONTIER_PAGE_SIZE,
  listThreadFrontiers,
  readThreadFrontier,
  setThreadFrontier,
} from './thread-read-frontier.ts';
import { threadReadFrontierSchemas } from './thread-read-frontier-schemas.ts';
import { editionRoutes } from './edition-routes.ts';
import { listContributions } from './external-contribution.ts';
import { listAuthorThreads, listAuthorPosts } from './author-item-reads.ts';
import { discussionSearchInputs, searchBoardReplies, searchSubjectReplies } from './discussion-search-sources.ts';
import { readAuthorContributionActions } from './author-contribution-actions.ts';
import {
  AuthorContributionActionsInputSchema,
  AuthorContributionActionsResponseSchema,
} from './author-contribution-actions-schema.ts';
import { listOwnDrafts, resumeOwnDraft } from './own-drafts.ts';
import { InvalidPublicationCursorError, listBoardThreads, type ContentBoardDependencies } from './boards.ts';
import { BoardPinLimitError } from './board-pin.ts';
import { searchManagedDiscussions } from './managed-search.ts';
import { selectionSearchSchemas } from './selection-search-schema.ts';
import { readDiscussionLinks, setDiscussionLink } from './discussion-links.ts';
import {
  DiscussionLinkInput,
  DiscussionLinkResult,
  DiscussionLinksQuery,
  DiscussionLinksResponse,
} from './discussion-link-schemas.ts';
import { classifyDiscussion, setDiscussionFields } from './classification-commands.ts';
import {
  readDiscussionClassifications,
  readPublicDiscussionClassifications,
  readPublicDiscussionLabels,
} from './classification-reader.ts';
import {
  CLASSIFY_THREAD_ACTION,
  DISCUSSION_DIRECTORY_GROUP,
  READ_CLASSIFICATIONS_ACTION,
} from './classification-evidence.ts';
import { classificationSchemas } from './classification-schemas.ts';
import { publicationPlaceControlRoutes } from './publication-place-controls.ts';
import { readPublicationPolicy } from './publication-policy.ts';
import { readPublicDiscussionSubjects, readRealmDiscussionSubjects } from './realm-discussion-subjects.ts';
import {
  PublicDiscussionSubjectsResponseSchema,
  RealmDiscussionSubjectsQuerySchema,
  RealmDiscussionSubjectsResponseSchema,
} from './realm-discussion-subject-schemas.ts';
import { listSubjectThreads, type SubjectThreadDependencies } from './subject-threads.ts';
import { listSubjectCommunity } from './subject-community-feed.ts';
import { InvalidSitemapCursorError, listSitemapThreads } from './sitemap.ts';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { FicDisclosureSchema, FicPostSchema } from '@rezics/operations/fic-post';
import { readFicPost } from './fic-post.ts';
import type { Static } from 'typebox';
import { parseItem } from 'structured-headers';
import { GrantDeniedError } from '../access/contract/index.ts';
import { softDeletePost } from './erase-post.ts';
import { restorePost } from './restore-post.ts';
import { readCurrentRestorationConflict } from './restoration-conflict.ts';
import { postEraseReceiptAccess } from './operations.ts';
import { appealRoutes } from './appeal-routes.ts';
import { moderationRoutes } from './moderation-routes.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import { deadlineClient, within } from './access-port.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { withAppliedCommandEffect } from '../http/problem.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { accessCheck } from './access-port.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { readPartition } from '../partition/partition.ts';
import { readSubjectVisibilityPoint } from '../semantic/subject-visibility-point.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { readSubjectRedirectHead } from '../semantic/subject-redirect.ts';
import readContainingThread from './read-containing-post-thread.sql';
import readLiveReview from './live-review-read.sql';
import { applyBoardCandidate } from './board-projection.ts';
import { projectDiscussionClassification } from './classification-maintenance.ts';
import { documentRoutes } from './document-routes.ts';
import { readContributedPost } from './contribution-present.ts';
import { sourceFenceRoutes } from './source-fence-routes.ts';
import { mediaModerationRoutes } from './media-moderation-routes.ts';
import {
  ContentForbiddenError,
  ContentNotFoundError as CommandNotFoundError,
  ContentUndisclosedError,
  claimContribution,
  createPost,
  createThread,
  ReviewConflictError,
  RevisionPreconditionError,
  reapplyPostBlock,
  revisePost,
  type ContentCommandDependencies,
} from './commands.ts';
import { InvalidMediaClaimError, MediaUnavailableError } from './media.ts';
import { DocumentTooLargeError, InvalidDocumentError, MAX_DOCUMENT_BYTES } from './document.ts';
import { mediaImportRoutes } from './media-import-routes.ts';
import { reportRoutes } from './report-routes.ts';
import { isErasedPlaceholder } from './model.ts';
import type { Anchored, AnchoredPosition, ReadContext } from './model.ts';
import { listLikes, LIKE_PAGE_SIZE } from './likes.ts';
import {
  REACTION_KINDS,
  changeLike,
  clearReaction,
  isReactionSetEnabled,
  setReaction,
  type ReactionKind,
} from './reactions.ts';
import { readThreadWatchState, unwatchThread, watchThread } from './watch.ts';
import { watchRoutes } from './watch-routes.ts';
import {
  listThreadReadingPositions,
  readThreadReadingPosition,
  setThreadReadingPosition,
  THREAD_POSITION_PAGE_SIZE,
} from './thread-reading-position.ts';
import { ACCEPTED_ANSWER_ACTION, readAcceptedAnswer, setAcceptedAnswer } from './accepted-answer.ts';
import { readThreadReplyLock, setThreadReplyLock } from './thread-reply-lock.ts';
import {
  COMMUNITY_POLL_CLOSE_ACTION,
  COMMUNITY_POLL_VOTE_ACTION,
  mutateThreadCommunityPoll,
  readThreadCommunityPoll,
} from './community-poll.ts';
import { CommunityPollBallotInputSchema, CommunityPollResponseSchema } from './community-poll-schemas.ts';
import type { ContentRuntime } from './runtime.ts';
import {
  readContentReadingPage,
  ReadingPageQuerySchema,
  ReadingPageResponseSchema,
  READING_PAGE_REQUEST_BYTES,
} from './reading-page.ts';
import { readContentHistoryPage } from './history-page-context.ts';
import { measurePostHistoryPhase } from '../request/post-history-phase.ts';
import { listPostRevisionHeaders } from './post-history-metadata.ts';
import type { ReadingPageViewerActionRuntime } from './reading-page.ts';
import { sourceFenceGovernanceRoutes } from './source-fence-governance-routes.ts';
import {
  ContentNotFoundError as ReadNotFoundError,
  InvalidThreadPostCursorError,
  listThreadPosts,
  readPost,
  readThread,
  withReplayedRevision,
  withReadingPagePlans,
  withThreadReadAdmission,
  type ItemView,
  type PostEntry,
  type ThreadView,
  type RetainContentRead,
  withReactionCounts,
  withReactionCountsAndCoverage,
  withViewerReactions,
  retainCurrentReactions,
  type SubjectReactionKind,
} from './reads.ts';
import {
  BoardThreadsQuerySchema,
  BoardThreadsResponseSchema,
  SitemapQuerySchema,
  SitemapThreadPageSchema,
  ContentIdSchema,
  ContentPageQuerySchema,
  PostPageResponseSchema,
  RevisionPageResponseSchema,
  PostRevisionHeadersResponseSchema,
  PostInputSchema,
  PostResponseSchema,
  ContributedPostResponseSchema,
  EditionSourceIdentitySchema,
  ReactionInputSchema,
  ReactionResponseSchema,
  SubjectOwnReactionResponseSchema,
  SubjectReactionRedirectResponseSchema,
  SubjectReactionInputSchema,
  SubjectReactionResponseSchema,
  RevisionInputSchema,
  strictContentSchema,
  ThreadInputSchema,
  ThreadResponseSchema,
  SubjectThreadsQuerySchema,
  SubjectThreadsResponseSchema,
  SubjectCommunityQuerySchema,
  SubjectCommunityResponseSchema,
  AuthorThreadsQuerySchema,
  AuthorThreadsResponseSchema,
  AuthorPostsQuerySchema,
  AuthorPostsResponseSchema,
  OwnDraftQuerySchema,
  OwnDraftResponseSchema,
} from './schemas.ts';
import { BoardSlowAdmissionUnavailableError, BoardSlowModeError, BoardSlowModeInputError } from './board-slow.ts';

export type Dependencies = ContentCommandDependencies &
  Pick<SubjectThreadDependencies, 'readFollowedAccounts'> &
  ContentBoardDependencies &
  ContentRuntime &
  Pick<ModerationDirectoryDependencies, 'readModerationAuthority' | 'readModerationCandidates'> &
  Readonly<{
    replyPublished?(threadId: string): void;
    readResources?: ResourceReader;
    viewerActionRuntime?: () => ReadingPageViewerActionRuntime;
    now: () => number;
    id: () => string;
  }>;
const params = t.Object({ id: t.String() }, { additionalProperties: false });
const positionCursor = t.String({ minLength: 1, maxLength: 4096 });
const replyLockVersion = t.Union([t.String({ format: 'uuid' }), t.Null()]);
const replyLockReason = t.Union([t.Literal('off_topic'), t.Literal('safety'), t.Literal('concluded'), t.Null()]);
const answerSelectionId = t.Union([t.String({ format: 'uuid' }), t.Null()]);
const answerReference = t.Union([
  t.Object(
    { postId: t.String({ format: 'uuid' }), revisionId: t.String({ format: 'uuid' }) },
    { additionalProperties: false },
  ),
  t.Null(),
]);
function readFailures() {
  return memoizedValue(readFailures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    404: problemSchema('not_found'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  }));
}
function writeFailures() {
  return memoizedValue(writeFailures, () => ({
    ...readFailures(),
    403: problemSchema('forbidden'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
  }));
}
function postingFailures() {
  return memoizedValue(postingFailures, () => ({
    ...writeFailures(),
    429: problemSchema('board_slow_mode', {
      retryAt: t.String({ format: 'date-time' }),
      intervalSeconds: t.Integer({ minimum: 1, maximum: 86400 }),
    }),
  }));
}
const SITEMAP_DESCRIPTION = (kind: 'boards' | 'threads') =>
  `Keyset feed of the public ${kind} for sitemaps, the same for every caller: it lists exactly what an anonymous ` +
  `reader can open, whatever bearer the request carries. Each page examines at most 4 × \`limit\` candidate rows, so it ` +
  `may return fewer than \`limit\` items, even none, with a non-null \`next\`. Follow \`next\` until it is ` +
  `\`null\`. \`lastModified\` is the last significant change of what the page shows; a post edit or removal does ` +
  `not advance it.`;
function sessionHeader() {
  return memoizedValue(sessionHeader, () => ({ [SESSION_HEADER]: t.String() }));
}
function commandHeaders() {
  return memoizedValue(commandHeaders, () =>
    t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }),
  );
}
function reviseHeaders() {
  return memoizedValue(reviseHeaders, () =>
    t.Object({ [IDEMPOTENCY_HEADER]: t.String(), 'if-match': t.Optional(t.String()) }, { additionalProperties: true }),
  );
}
const readSecurity = [{ bearerAuth: [] }, {}];
function directoryRead() {
  return memoizedValue(directoryRead, () => ({
    'x-exposure': `gate:${DISCUSSION_DIRECTORY_GROUP}`,
    'x-action': 'realm:read',
    'x-private-response': true,
    'x-resource-types': ['community.realm'],
    security: readSecurity,
  }));
}
function directoryFailures() {
  return {
    ...readFailures(),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
  };
}
const writeSecurity = [{ bearerAuth: [] }];
function writeRate() {
  return memoizedValue(writeRate, () => defineRateLimit({ family: 'write', units: 1 }));
}
function reactionInput() {
  return memoizedValue(reactionInput, () => strictContentSchema(ReactionInputSchema()));
}
function reactionResponse() {
  return memoizedValue(reactionResponse, () => strictContentSchema(ReactionResponseSchema()));
}
function subjectReactionInput() {
  return memoizedValue(subjectReactionInput, () => strictContentSchema(SubjectReactionInputSchema()));
}
function subjectReactionResponse() {
  return memoizedValue(subjectReactionResponse, () => strictContentSchema(SubjectReactionResponseSchema()));
}
function subjectOwnReactionResponse() {
  return memoizedValue(subjectOwnReactionResponse, () => strictContentSchema(SubjectOwnReactionResponseSchema()));
}
function threadInput() {
  return memoizedValue(threadInput, () => strictContentSchema(ThreadInputSchema()));
}
function postInput() {
  return memoizedValue(postInput, () => contentValidator(PostInputSchema()));
}
function revisionInput() {
  return memoizedValue(revisionInput, () => strictContentSchema(RevisionInputSchema()));
}
function blockRevisionInput() {
  return memoizedValue(blockRevisionInput, () =>
    strictContentSchema(
      t.Object(
        {
          baseRevisionId: t.String({ format: 'uuid' }),
          sourceRevisionId: t.String({ format: 'uuid' }),
          blockId: t.String({ minLength: 1, maxLength: 256 }),
        },
        { additionalProperties: false },
      ),
    ),
  );
}
function threadResponse() {
  return memoizedValue(threadResponse, () => strictContentSchema(ThreadResponseSchema()));
}
function postResponse() {
  return memoizedValue(postResponse, () => contentValidator(PostResponseSchema()));
}
function sitemapQuery() {
  return memoizedValue(sitemapQuery, () => strictContentSchema(SitemapQuerySchema));
}
function sitemapThreadPage() {
  return memoizedValue(sitemapThreadPage, () => strictContentSchema(SitemapThreadPageSchema));
}
function sitemapFailures() {
  return memoizedValue(sitemapFailures, () => ({
    ...readFailures(),
    400: problemSchema('invalid_request', 'invalid_cursor'),
  }));
}
function subjectThreadsQuery() {
  return memoizedValue(subjectThreadsQuery, () =>
    strictContentSchema(
      t.Object(
        {
          ...SubjectThreadsQuerySchema().properties,
          limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
        },
        { additionalProperties: false },
      ),
    ),
  );
}
function subjectThreadsResponse() {
  return memoizedValue(subjectThreadsResponse, () => contentValidator(SubjectThreadsResponseSchema()));
}
function subjectCommunityResponse() {
  return memoizedValue(subjectCommunityResponse, () => strictContentSchema(SubjectCommunityResponseSchema()));
}

function varySubjectLabels(headers: Record<string, unknown>) {
  const key = Object.keys(headers).find((name) => name.toLowerCase() === 'vary') ?? 'vary';
  const fields = String(headers[key] ?? '')
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
  if (fields.includes('*')) return;
  for (const name of ['Authorization', 'Accept-Language'])
    if (!fields.some((field) => field.toLowerCase() === name.toLowerCase())) fields.push(name);
  headers[key] = fields.join(', ');
}

function authorThreadsQuery() {
  return memoizedValue(authorThreadsQuery, () =>
    strictContentSchema(
      t.Object(
        {
          ...AuthorThreadsQuerySchema.properties,
          limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
        },
        { additionalProperties: false },
      ),
    ),
  );
}
function authorThreadsResponse() {
  return memoizedValue(authorThreadsResponse, () => contentValidator(AuthorThreadsResponseSchema()));
}
function authorPostsQuery() {
  return memoizedValue(authorPostsQuery, () =>
    strictContentSchema(
      t.Object(
        {
          ...AuthorPostsQuerySchema.properties,
          limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
        },
        { additionalProperties: false },
      ),
    ),
  );
}
function authorPostsResponse() {
  return memoizedValue(authorPostsResponse, () => contentValidator(AuthorPostsResponseSchema()));
}

/** First-page lists and the first reply share a listener with concurrent readers. */
export function prepareContentHttpValidators() {
  subjectThreadsResponse().prepare();
  authorPostsResponse().prepare();
  authorThreadsResponse().prepare();
  postInput().prepare();
  postResponse().prepare();
}

function ownDraftQuery() {
  return memoizedValue(ownDraftQuery, () => strictContentSchema(OwnDraftQuerySchema));
}
function ownDraftResponse() {
  return memoizedValue(ownDraftResponse, () => strictContentSchema(OwnDraftResponseSchema));
}
function postPageResponse() {
  return memoizedValue(postPageResponse, () => strictContentSchema(PostPageResponseSchema()));
}
function revisionPageResponse() {
  return memoizedValue(revisionPageResponse, () => strictContentSchema(RevisionPageResponseSchema()));
}
function revisionHeadersResponse() {
  return memoizedValue(revisionHeadersResponse, () => strictContentSchema(PostRevisionHeadersResponseSchema()));
}

/** Bound byte consumption before JSON parsing or entering a command. */
async function parseContentBody(
  { request, contentType }: { request: Request; contentType: string },
  oversized: WeakSet<Request>,
) {
  if (contentType !== 'application/json' || !request.body) throw new ProblemError('invalid_request');
  reserveIngressBody(request, MAX_DOCUMENT_BYTES);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_DOCUMENT_BYTES) {
        await reader.cancel();
        oversized.add(request);
        return {};
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ProblemError('invalid_request');
  }
}

/** A collapsed or repeated search must never broaden a managed selection. */
function requireSingleOpeningQuery(request: Request, term?: string) {
  const values = new URL(request.url).searchParams.getAll('query');
  if (values.length !== (term === undefined ? 0 : 1) || values[0] !== term) throw new ProblemError('invalid_request');
}

async function contentOperation<T>(operation: (applied: () => void) => Promise<T>): Promise<T> {
  let applied = false;
  try {
    return await operation(() => {
      applied = true;
    });
  } catch (error) {
    if (applied) return withAppliedCommandEffect(async () => contentFailure(error));
    return contentFailure(error);
  }
}

function contentFailure(error: unknown): never {
  if (error instanceof BoardSlowModeInputError) throw new ProblemError('invalid_request');
  if (error instanceof BoardSlowModeError)
    throw new ProblemError('board_slow_mode', {
      effectStatus: 'not_applied',
      extensions: { retryAt: error.retryAt, intervalSeconds: error.intervalSeconds },
      headers: { 'retry-after': new Date(Math.ceil(Date.parse(error.retryAt) / 1000) * 1000).toUTCString() },
    });
  if (error instanceof BoardSlowAdmissionUnavailableError)
    throw new ProblemError('dependency_unavailable', {
      effectStatus: 'not_applied',
      headers: { 'retry-after': String(error.retryAfterSeconds) },
    });
  if (error instanceof ContentUndisclosedError) throw new ProblemError('not_found', { effectStatus: 'not_applicable' });
  if (error instanceof DocumentTooLargeError) throw new ProblemError('content_too_large');
  if (error instanceof InvalidDocumentError) throw new ProblemError('invalid_request');
  if (error instanceof InvalidMediaClaimError) throw new ProblemError('invalid_request');
  if (error instanceof MediaUnavailableError) throw new ProblemError('media_unavailable');
  if (error instanceof CommandNotFoundError || error instanceof ReadNotFoundError) throw new ProblemError('not_found');
  if (error instanceof ContentForbiddenError || error instanceof GrantDeniedError) throw new ProblemError('forbidden');
  if (error instanceof InvalidSitemapCursorError || error instanceof InvalidPublicationCursorError)
    throw new ProblemError('invalid_cursor');
  if (error instanceof BoardPinLimitError) throw new ProblemError('conflict');
  if (error instanceof ReviewConflictError) throw new ProblemError('conflict');
  if (error instanceof RevisionPreconditionError) throw new ProblemError('precondition_failed');
  if (
    error instanceof TypeError &&
    (error.message === 'Invalid content cursor' || error.message === 'Invalid reaction kind')
  )
    throw new ProblemError('invalid_request');
  throw error;
}

function expectedRevision(header: string | null): string | null {
  if (header === null) return null;
  let value: unknown;
  try {
    [value] = parseItem(header);
  } catch {
    throw new ProblemError('invalid_request');
  }
  if (typeof value !== 'string' || routeOf(value) === null) throw new ProblemError('invalid_request');
  return value;
}

function existingId(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('not_found');
  return route;
}

function requestContext(request: Request, deadline: number, dependencies: Pick<Dependencies, 'id'>) {
  return {
    idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
    deadline,
    requestId: dependencies.id(),
  };
}

function sessionComponent(anchor: AnchoredPosition) {
  return { partition: anchor.partition.partitionNo, epoch: anchor.epoch, position: anchor.position };
}

export function contentRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies) {
  const {
    ClassificationChanged,
    DiscussionAssignmentInput,
    DiscussionClassificationsQuery,
    DiscussionClassificationsResponse,
    PublicDiscussionClassificationsQuery,
    PublicDiscussionClassificationsResponse,
    PublicDiscussionLabelsQuery,
    PublicDiscussionLabelsResponse,
    DiscussionFieldsInput,
  } = classificationSchemas();
  const { DiscussionViewListSchema, DiscussionViewChangeSchema, DiscussionViewReceiptSchema } = discussionViewSchemas();
  const { DiscussionListCommandSchema, DiscussionListsSchema } = discussionListSchemas();
  const { ThreadFrontierItemSchema, ThreadReadFrontierCommandSchema, ThreadReadFrontierSchema } =
    threadReadFrontierSchemas();
  const { ManagedDiscussionSearch, SelectionSearchResponse } = selectionSearchSchemas();
  const { BoardSearchInput, SubjectSearchInput } = discussionSearchInputs();
  const positionItem = t.Object(
    {
      threadId: ContentIdSchema,
      title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
      kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
      position: t.Union([
        t.Object({ state: t.Literal('saved'), postId: ContentIdSchema }, { additionalProperties: false }),
        t.Object({ state: t.Literal('restart') }, { additionalProperties: false }),
      ]),
    },
    { additionalProperties: false },
  );
  const positionPage = t.Object(
    {
      items: t.Array(positionItem, { maxItems: THREAD_POSITION_PAGE_SIZE }),
      next: t.Union([positionCursor, t.Null()]),
    },
    { additionalProperties: false },
  );
  const placeControls = publicationPlaceControlRoutes(app, dependencies);
  const oversized = new WeakSet<Request>();
  const parseBody = (context: { request: Request; contentType: string }) => parseContentBody(context, oversized);
  const rejectOversized = ({ request }: { request: Request }) => {
    // Elysia wraps parser exceptions as 400. Raise the shared problem in the transform stage,
    // before schema validation, authorization, receipts or command effects.
    if (oversized.delete(request)) throw new ProblemError('content_too_large');
  };
  const selectionSearch = {
    params: t.Object({ realmId: ContentIdSchema }, { additionalProperties: false }),
    body: strictContentSchema(ManagedDiscussionSearch),
    response: {
      ...directoryFailures(),
      200: strictContentSchema(SelectionSearchResponse),
      400: problemSchema('invalid_request', 'invalid_cursor'),
      413: problemSchema('content_too_large'),
    },
  };
  // This is an internal route+ID point lookup, never disclosure or authorization.
  // The read/command port checks the full current chain before returning any bytes.
  async function containingThread(postId: string, context: ReadContext): Promise<string> {
    const route = existingId(postId);
    if (dependencies.now() >= context.deadline) throw new ProblemError('deadline_exceeded');
    const row = await withConnection(dependencies.pool, (client) =>
      readContainingThread.run(client, { route, id: postId }),
    );
    if (!row) throw new ProblemError('not_found');
    return row.thread_id;
  }

  async function exactPost(
    threadId: string,
    postId: string,
    context: ReadContext,
    revisionId: string,
    replayedRevisionId?: string,
  ): Promise<Anchored<ItemView>>;
  async function exactPost(threadId: string, postId: string, context: ReadContext): Promise<Anchored<PostEntry>>;
  async function exactPost(
    threadId: string,
    postId: string,
    context: ReadContext,
    revisionId?: string,
    replayedRevisionId?: string,
  ): Promise<Anchored<PostEntry>> {
    if (revisionId !== undefined && existingId(revisionId) !== existingId(postId)) throw new ProblemError('not_found');
    if (replayedRevisionId !== undefined && existingId(replayedRevisionId) !== existingId(postId))
      throw new ProblemError('not_found');
    const read = () => readPost(dependencies, threadId, postId, context, revisionId);
    const result =
      replayedRevisionId === undefined ? await read() : await withReplayedRevision(replayedRevisionId, read);
    if (!result.value) throw new ProblemError('not_found');
    if (revisionId !== undefined && isErasedPlaceholder(result.value))
      throw new Error('An exact post read returned an erased placeholder');
    return { value: result.value, anchor: result.anchor };
  }

  // Protected preflight rejects anonymous callers before validating tuple inputs.
  app.onTransform(({ request }) => {
    if (
      !request.headers.has('authorization') &&
      request.method === 'GET' &&
      new URL(request.url).pathname === customMethod('/v1/sourceFences', 'check')
    )
      throw new AuthenticationError(401, 'Bearer');
  });

  const routes = watchRoutes(
    editionRoutes(
      appealRoutes(
        moderationRoutes(
          reportRoutes(
            documentRoutes(
              mediaImportRoutes(
                mediaModerationRoutes(
                  sourceFenceGovernanceRoutes(sourceFenceRoutes(app, dependencies), dependencies),
                  dependencies,
                ),
                dependencies,
              ),
              dependencies,
            ),
            dependencies,
          ),
          dependencies,
        ),
        dependencies,
      ),
      dependencies,
    ),
    dependencies,
  )
    .get(
      '/v1/me/moderation-directory',
      {
        query: strictContentSchema(ModerationDirectoryQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(ModerationDirectoryPageSchema, moderationDirectoryPageIssues), {
            ...sessionHeader(),
            'cache-control': t.String(),
          }),
          ...readFailures(),
        },
        detail: {
          operationId: 'moderation.directory',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ query, actor, admission, job, set, request }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          readNativeModerationDirectory(
            actor,
            {
              ...query,
              limit: query.limit === undefined ? 20 : Number(query.limit),
            },
            dependencies,
            { deadline: job.deadline, credential: request.headers.get('authorization') ?? '' },
          ),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/publicDiscussionSubjects',
      {
        params: t.Object({ realmId: ContentIdSchema }, { additionalProperties: false }),
        query: strictContentSchema(RealmDiscussionSubjectsQuerySchema),
        response: {
          ...directoryFailures(),
          200: strictContentSchema(PublicDiscussionSubjectsResponseSchema),
          400: problemSchema('invalid_request', 'invalid_cursor'),
        },
        detail: {
          ...directoryRead(),
          operationId: 'realm.public_discussion_subjects',
          description: 'Browse current opening references while the public discussion directory is open.',
        },
      },
      async ({ params: { realmId }, query, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readPublicDiscussionSubjects(dependencies, realmId, { actor, deadline: job.deadline }, query),
          ),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/publicDiscussionClassifications',
      {
        params: t.Object({ realmId: ContentIdSchema }, { additionalProperties: false }),
        query: strictContentSchema(PublicDiscussionClassificationsQuery),
        response: {
          ...directoryFailures(),
          200: strictContentSchema(PublicDiscussionClassificationsResponse),
          400: problemSchema('invalid_request', 'invalid_cursor'),
        },
        detail: {
          ...directoryRead(),
          operationId: 'realm.public_discussion_classifications',
          description: 'Browse eligible fields and current discussions while the public discussion directory is open.',
        },
      },
      async ({ params: { realmId }, query, request, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireSingleOpeningQuery(request, query.query);
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readPublicDiscussionClassifications(dependencies, realmId, { actor, deadline: job.deadline }, query),
          ),
        );
      },
    )
    .post(
      '/v1/realms/:realmId/publicDiscussionSearch',
      {
        ...selectionSearch,
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        detail: {
          ...directoryRead(),
          operationId: 'realm.public_discussion_search',
          'x-read-only': true,
          description: 'Search readable replies in the selected public directory. Continue even after an empty window.',
        },
      },
      async ({ params: { realmId }, body, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            searchManagedDiscussions(dependencies, realmId, { actor, deadline: job.deadline }, body, true),
          ),
        );
      },
    )
    .post(
      '/v1/realms/:realmId/discussionSearch',
      {
        ...selectionSearch,
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        detail: {
          operationId: 'realm.discussion_search',
          description: 'Search readable replies in the selected Realm. Include titles and openings for discovery.',
          'x-read-only': true,
          'x-exposure': 'gate:realm_discussion_classification',
          'x-action': READ_CLASSIFICATIONS_ACTION,
          'x-required-actions': [READ_CLASSIFICATIONS_ACTION, 'realm:read'],
          'x-private-response': true,
          'x-authority-resource-types': ['community.realm'],
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, body, actor, admission, job, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            searchManagedDiscussions(dependencies, realmId, { actor, deadline: job.deadline }, body, false),
          ),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/publicDiscussionLabels/:threadId',
      {
        params: t.Object({ realmId: ContentIdSchema, threadId: ContentIdSchema }, { additionalProperties: false }),
        query: strictContentSchema(PublicDiscussionLabelsQuery),
        response: {
          ...directoryFailures(),
          200: strictContentSchema(PublicDiscussionLabelsResponse),
        },
        detail: {
          ...directoryRead(),
          operationId: 'realm.public_discussion_labels',
          description:
            'Read current labels for the displayed opening revision while the public discussion directory is open.',
        },
      },
      async ({ params: { realmId, threadId }, query, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readPublicDiscussionLabels(
              dependencies,
              realmId,
              { actor, deadline: job.deadline },
              threadId,
              query.openingRevisionId,
            ),
          ),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/publicDiscussionLinks/:threadId',
      {
        params: t.Object({ realmId: ContentIdSchema, threadId: ContentIdSchema }, { additionalProperties: false }),
        query: strictContentSchema(DiscussionLinksQuery),
        response: {
          ...directoryFailures(),
          200: strictContentSchema(DiscussionLinksResponse),
          400: problemSchema('invalid_request', 'invalid_cursor'),
        },
        detail: {
          ...directoryRead(),
          operationId: 'realm.public_discussion_links',
          description: 'Follow disclosed discussion links from this opening in the public Realm directory.',
        },
      },
      async ({ params: { realmId, threadId }, actor, query, job, set, admission }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readDiscussionLinks(dependencies, realmId, threadId, { actor, deadline: job.deadline }, query, 'public'),
          ),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/discussionLinks/:threadId',
      {
        params: t.Object({ realmId: ContentIdSchema, threadId: ContentIdSchema }, { additionalProperties: false }),
        query: DiscussionLinksQuery,
        response: {
          ...directoryFailures(),
          200: DiscussionLinksResponse,
          400: problemSchema('invalid_request', 'invalid_cursor'),
        },
        detail: {
          operationId: 'realm.discussion_links',
          'x-exposure': 'gate:realm_discussion_classification',
          'x-action': READ_CLASSIFICATIONS_ACTION,
          'x-required-actions': [READ_CLASSIFICATIONS_ACTION, 'realm:read'],
          'x-private-response': true,
          'x-authority-resource-types': ['community.realm'],
          security: writeSecurity,
        },
      },
      async ({ params: { realmId, threadId }, actor, query, job, set, admission }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readDiscussionLinks(dependencies, realmId, threadId, { actor, deadline: job.deadline }, query, 'private'),
          ),
        );
      },
    )
    .put(
      '/v1/realms/:realmId/discussionLinks/:threadId',
      {
        params: t.Object({ realmId: ContentIdSchema, threadId: ContentIdSchema }, { additionalProperties: false }),
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: DiscussionLinkInput,
        response: {
          200: withHeaders(DiscussionLinkResult, sessionHeader()),
          ...writeFailures(),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'realm.discussion_links_set',
          description: 'Link two current Realm discussions or withdraw the identified link without moving replies.',
          'x-exposure': 'gate:realm_discussion_classification',
          'x-action': 'realm:manage',
          'x-required-actions': ['realm:manage', 'realm:read'],
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { realmId, threadId }, body, request, job, session, set, admission }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const context = requestContext(request, job.deadline, dependencies);
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const result = await setDiscussionLink(dependencies, actor, realmId, threadId, body, context);
            applied();
            session.record(result);
            return result.value;
          }),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/discussionSubjects',
      {
        params: t.Object({ realmId: t.String() }, { additionalProperties: false }),
        query: RealmDiscussionSubjectsQuerySchema,
        response: {
          ...readFailures(),
          200: RealmDiscussionSubjectsResponseSchema,
          400: problemSchema('invalid_request', 'invalid_cursor'),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'realm.discussion_subjects',
          'x-exposure': 'gate:realm_discussion_classification',
          'x-action': READ_CLASSIFICATIONS_ACTION,
          'x-required-actions': [READ_CLASSIFICATIONS_ACTION, 'realm:read'],
          'x-private-response': true,
          'x-authority-resource-types': ['community.realm'],
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, query, actor, admission, job, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readRealmDiscussionSubjects(dependencies, realmId, { actor, deadline: job.deadline }, query),
          ),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/discussionClassifications',
      {
        params: t.Object({ realmId: ContentIdSchema }, { additionalProperties: false }),
        query: DiscussionClassificationsQuery,
        response: {
          ...readFailures(),
          200: DiscussionClassificationsResponse,
          400: problemSchema('invalid_request', 'invalid_cursor'),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'realm.discussion_classifications',
          'x-exposure': 'gate:realm_discussion_classification',
          'x-action': READ_CLASSIFICATIONS_ACTION,
          'x-required-actions': [READ_CLASSIFICATIONS_ACTION, 'realm:read'],
          'x-private-response': true,
          'x-authority-resource-types': ['community.realm'],
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, query, request, actor, admission, job, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        requireSingleOpeningQuery(request, query.query);
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readDiscussionClassifications(dependencies, realmId, { actor, deadline: job.deadline }, query),
          ),
        );
      },
    )
    .get(
      '/v1/realms/:realmId/discussionForm',
      {
        params: t.Object({ realmId: ContentIdSchema }, { additionalProperties: false }),
        response: {
          ...readFailures(),
          200: DiscussionClassificationsResponse,
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'realm.discussion_form',
          description:
            'Read the choices required for a new discussion. Requires posting authority and returns no threads.',
          'x-authority-resource-types': ['community.realm'],
          'x-exposure': 'public',
          'x-action': 'thread:create',
          'x-required-actions': ['thread:create', 'realm:read', 'realm:participate'],
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          security: writeSecurity,
        },
      },
      async ({ params: { realmId }, request, actor, admission, job, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        requireSingleOpeningQuery(request);
        return contentOperation(() =>
          admission.run('normal', job, () =>
            readDiscussionClassifications(
              dependencies,
              realmId,
              { actor, deadline: job.deadline },
              { fieldsOnly: 'yes' },
              true,
            ),
          ),
        );
      },
    )
    .put(
      '/v1/realms/:realmId/discussionFields',
      {
        params: t.Object({ realmId: ContentIdSchema }, { additionalProperties: false }),
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: DiscussionFieldsInput,
        response: {
          200: withHeaders(ClassificationChanged, sessionHeader()),
          ...writeFailures(),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'realm.discussion_fields_set',
          'x-exposure': 'gate:realm_discussion_classification',
          'x-action': 'realm:manage',
          'x-required-actions': ['realm:manage', 'realm:read'],
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { realmId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const context = requestContext(request, job.deadline, dependencies);
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const result = await setDiscussionFields(dependencies, actor, realmId, body, context);
            applied();
            session.record(result);
            return result.value;
          }),
        );
      },
    )
    .put(
      '/v1/realms/:realmId/discussionClassifications/:threadId',
      {
        params: t.Object({ realmId: ContentIdSchema, threadId: ContentIdSchema }, { additionalProperties: false }),
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: DiscussionAssignmentInput,
        response: {
          200: withHeaders(ClassificationChanged, sessionHeader()),
          ...writeFailures(),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'realm.discussion_classifications_set',
          description: 'Classify as the opening author, a delegated participant or a manager of this Realm.',
          'x-exposure': 'gate:realm_discussion_classification',
          'x-action': CLASSIFY_THREAD_ACTION,
          'x-required-actions': [CLASSIFY_THREAD_ACTION, 'realm:read'],
          'x-private-response': true,
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { realmId, threadId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const context = requestContext(request, job.deadline, dependencies);
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const result = await classifyDiscussion(dependencies, actor, realmId, threadId, body, context);
            applied();
            session.record(result);
            const { boardId, revision, changed } = result.value;
            if (!result.replayed && changed)
              await projectDiscussionClassification(dependencies.pool, boardId, threadId, job.deadline);
            return { revision };
          }),
        );
      },
    )
    .post(
      '/v1/threads',
      {
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: threadInput(),
        response: {
          201: withHeaders(threadResponse(), { ...sessionHeader(), location: t.String() }),
          ...postingFailures(),
          412: problemSchema('precondition_failed'),
          409: t.Union([
            problemSchema('conflict', { existingThreadId: t.Optional(t.String({ format: 'uuid' })) }),
            problemSchema('media_unavailable'),
          ]),
        },
        detail: {
          operationId: 'thread.create',
          description:
            'Create a thread and opening post. For one video comment, send comment: true, title: null, the Video work subjectId and published visibility. Publishing as another account requires a grant and a public discussion without a Subject. For a reviewed personal discussion, precondition binds the author and Realm head (null in Global). A stale review fails with 412 on a fresh command.',
          'x-authority-resource-types': ['community.realm', 'semantic.context'],
          'x-exposure': 'public',
          'x-action': 'thread:create',
          'x-resource-types': ['content.thread', 'content.post', 'community.realm', 'semantic.context'],
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const context = requestContext(request, job.deadline, dependencies);
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            let result: Awaited<ReturnType<typeof createThread>>;
            try {
              result = await createThread(dependencies, actor, body, context);
            } catch (error) {
              if (!(error instanceof ReviewConflictError) || !error.placeId || !error.subjectId) throw error;
              const { placeId, subjectId } = error;
              const row = await withConnection(dependencies.pool, (client) =>
                readLiveReview.run(client, {
                  route: routeOf(actor.accountId)!,
                  place_id: placeId,
                  author_id: actor.accountId,
                  subject_id: subjectId,
                }),
              );
              throw new ProblemError('conflict', {
                ...(row ? { extensions: { existingThreadId: row.thread_id } } : {}),
              });
            }
            applied();
            const readContext = { actor, deadline: job.deadline };
            const thread = await readThread(dependencies, result.value.threadId, readContext);
            if (!thread.value) throw new ProblemError('not_found');
            // A replay returns the stored outcome. Projecting again would commit a
            // candidate event from the later read watermark.
            if (!result.replayed && !thread.value.comment) {
              await applyBoardCandidate(dependencies.pool, {
                id: thread.value.id,
                boardId: thread.value.boardId,
                createdAt: thread.value.createdAt,
                ...(thread.value.publishedAt ? { publishedAt: thread.value.publishedAt } : {}),
                ...(thread.value.question ? { question: thread.value.question } : {}),
                epoch: thread.anchor.epoch,
                position: thread.anchor.position,
              });
              if (
                thread.value.kind === 'discussion' &&
                thread.value.placeId !== GLOBAL_CONTEXT &&
                thread.value.visibility === 'published'
              )
                await projectDiscussionClassification(
                  dependencies.pool,
                  thread.value.boardId,
                  thread.value.id,
                  job.deadline,
                );
            }
            const post = await exactPost(
              result.value.threadId,
              result.value.itemId,
              readContext,
              result.value.revisionId,
              result.replayed ? result.value.revisionId : undefined,
            );
            session.record(result);
            session.record(sessionComponent(thread.anchor));
            session.record(sessionComponent(post.anchor));
            set.status = 201;
            set.headers.location = `/v1/threads/${result.value.threadId}`;
            return {
              thread: {
                ...thread.value,
                licence: post.value.licence,
                subjectIds: post.value.subjectIds,
                boardId: post.value.boardId,
                firstPost: post.value,
              },
            };
          }),
        );
      },
    )
    .post(
      '/v1/realms/:realmId/rules-openings',
      {
        params: t.Object({ realmId: t.String({ format: 'uuid' }) }, { additionalProperties: false }),
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: t.Object(
          {
            expectedHead: t.String({ format: 'uuid' }),
            title: t.String({ minLength: 1, maxLength: 1024 }),
            body: PostInputSchema().properties.body,
          },
          { additionalProperties: false },
        ),
        response: {
          201: withHeaders(
            strictContentSchema(
              t.Object(
                { ...ThreadResponseSchema().properties, ...PostResponseSchema().properties },
                { additionalProperties: false },
              ),
            ),
            { ...sessionHeader(), location: t.String() },
          ),
          ...postingFailures(),
          412: problemSchema('precondition_failed'),
        },
        detail: {
          operationId: 'realm.rules_opening_publish',
          'x-authority-resource-types': ['community.realm'],
          'x-resource-types': ['community.realm', 'content.thread', 'content.post'],
          'x-exposure': 'public',
          'x-action': 'thread:create',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { realmId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const result = await createThread(
              dependencies,
              actor,
              {
                rules: { realmId, expectedHead: body.expectedHead },
                title: body.title,
                body: body.body,
              },
              requestContext(request, job.deadline, dependencies),
            );
            applied();
            const context = { actor, deadline: job.deadline };
            const thread = await readThread(dependencies, result.value.threadId, context);
            if (!thread.value) throw new ProblemError('not_found');
            if (!result.replayed)
              await applyBoardCandidate(dependencies.pool, {
                id: thread.value.id,
                boardId: thread.value.boardId,
                createdAt: thread.value.createdAt,
                ...(thread.value.publishedAt ? { publishedAt: thread.value.publishedAt } : {}),
                epoch: thread.anchor.epoch,
                position: thread.anchor.position,
              });
            const post = await exactPost(
              result.value.threadId,
              result.value.itemId,
              context,
              result.value.revisionId,
              result.replayed ? result.value.revisionId : undefined,
            );
            session.record(result);
            session.record(sessionComponent(thread.anchor));
            session.record(sessionComponent(post.anchor));
            set.status = 201;
            set.headers.location = `/v1/threads/${result.value.threadId}`;
            return { thread: { ...thread.value, firstPost: post.value }, post: post.value };
          }),
        );
      },
    )
    .get(
      '/v1/threads/:id',
      {
        params,
        response: { 200: withHeaders(threadResponse(), sessionHeader()), ...readFailures() },
        detail: {
          operationId: 'thread.get',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        existingId(id);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            let authorErasure: AuthorErasureAdmission | undefined;
            const context = { actor, deadline: job.deadline };
            let finish!: Parameters<RetainContentRead<ThreadView>>[0];
            const read = () =>
              readThread(dependencies, id, context, (current) => {
                finish = current;
              });
            const result = await (actor.kind === 'account'
              ? withThreadReadAdmission(async () => {
                  authorErasure = await readAuthorErasureAdmission(dependencies, id, { ...context, actor });
                }, read)
              : read());
            if (!result.value) throw new ProblemError('not_found');
            session.record(sessionComponent(result.anchor));
            const [thread] = await withViewerReactions(dependencies, actor, [result.value], 'thread', job.deadline);
            if (!thread) throw new ProblemError('not_found');
            const counted = await withReactionCounts(dependencies, [thread], job.deadline);
            const shown = counted.items[0];
            if (!shown) throw new ProblemError('not_found');
            // Recheck the original source and authority after enrichment; a replacement head is not this response.
            const final = await finish();
            if (!final.value) throw new ProblemError('not_found');
            session.record(sessionComponent(final.anchor));
            if (actor.kind === 'account') set.headers['cache-control'] = 'private, no-store';
            return {
              thread: retainCurrentReactions(final.value, shown),
              reactionsAsOf: counted.reactionsAsOf,
              ...(authorErasure ? { authorErasure } : {}),
            };
          }),
        );
      },
    )
    .post(
      '/v1/threads/:id/posts',
      {
        params,
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: postInput().wire,
        response: {
          201: withHeaders(postResponse().wire, sessionHeader()),
          ...postingFailures(),
          412: problemSchema('precondition_failed'),
          409: problemSchema('media_unavailable', 'thread_locked'),
        },
        detail: {
          operationId: 'post.create',
          description:
            'Reply to a thread. Publishing as another account requires a grant and a public discussion. A reviewed personal reply requires boardId and parentId with precondition. Supply the current place, author, Realm head (null in Global), opening and parent revisions, and Board, thread and parent security revisions. A stale review fails with 412 on a fresh command.',
          'x-authority-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'post:create',
          'x-resource-types': ['content.post'],
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        existingId(id);
        const context = requestContext(request, job.deadline, dependencies);
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const result = await createPost(dependencies, actor, { ...body, threadId: id }, context);
            if (!result.replayed) dependencies.replyPublished?.(result.value.threadId);
            applied();
            const post = await exactPost(
              result.value.threadId,
              result.value.itemId,
              { actor, deadline: job.deadline },
              result.value.revisionId,
              result.replayed ? result.value.revisionId : undefined,
            );
            session.record(result);
            session.record(sessionComponent(post.anchor));
            set.status = 201;
            return { post: post.value };
          }),
        );
      },
    )
    .get(
      '/v1/threads/:id/posts',
      {
        params,
        query: ContentPageQuerySchema,
        response: { 200: withHeaders(postPageResponse(), sessionHeader()), ...readFailures() },
        detail: {
          operationId: 'post.list',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'post:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session }) => {
        existingId(id);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            // Totals are read between the entries' disclosure and the thread's final disclosure.
            let counted: Awaited<ReturnType<typeof withReactionCountsAndCoverage<PostEntry>>> | undefined;
            const page = await listThreadPosts(
              dependencies,
              id,
              { actor, deadline: job.deadline },
              query.cursor,
              query.limit ?? 20,
              async (entries) => {
                const posts = await withViewerReactions(dependencies, actor, entries, 'post', job.deadline);
                counted = await withReactionCountsAndCoverage(dependencies, posts, job.deadline);
              },
            );
            if (!counted) throw new Error('Thread post totals did not complete');
            session.record(sessionComponent(page.anchor));
            const enriched = new Map(counted.items.map((post) => [post.id, post]));
            const visible = new Set(page.entries.map((post) => post.id));
            const sources = counted.targetFreshness.filter((target) => visible.has(target.id));
            let reactionsAsOf: typeof counted.reactionsAsOf = null;
            for (const { source } of sources) {
              if (
                !reactionsAsOf ||
                source.epoch < reactionsAsOf.epoch ||
                (source.epoch === reactionsAsOf.epoch && BigInt(source.position) < BigInt(reactionsAsOf.position))
              )
                reactionsAsOf = source;
            }
            return {
              posts: page.entries.map((post) => {
                const countedPost = enriched.get(post.id);
                return countedPost === undefined ? post : retainCurrentReactions(post, countedPost);
              }),
              next: page.nextCursor,
              reactionsAsOf,
            };
          }),
        );
      },
    )
    .get(
      '/v1/threads/:id/reply-tail',
      {
        params,
        response: {
          200: withHeaders(
            t.Object({ cursor: t.Union([t.String(), t.Null()]) }, { additionalProperties: false }),
            sessionHeader(),
          ),
          ...readFailures(),
        },
        detail: {
          operationId: 'thread.reply_tail',
          'x-exposure': 'public',
          'x-action': 'post:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        existingId(id);
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const location = await locateReplyTail(dependencies, id, { actor, deadline: job.deadline });
            session.record(sessionComponent(location.anchor));
            return location.value;
          }),
        );
      },
    )
    .get(
      '/v1/threads/:id/posts/:postId/location',
      {
        query: t.Object({ sort: t.Optional(t.Literal('new')) }, { additionalProperties: false }),
        params: t.Object({ id: t.String(), postId: t.String() }, { additionalProperties: false }),
        response: {
          200: withHeaders(
            t.Object({ cursor: t.Union([t.String(), t.Null()]) }, { additionalProperties: false }),
            sessionHeader(),
          ),
          ...readFailures(),
        },
        detail: { operationId: 'post.locate', 'x-exposure': 'public', 'x-action': 'post:read', security: readSecurity },
      },
      async ({ params: { id, postId }, query, actor, admission, job, session, set }) => {
        existingId(id);
        existingId(postId);
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const location = await locateThreadPost(
              dependencies,
              id,
              postId,
              { actor, deadline: job.deadline },
              query.sort,
            );
            session.record(sessionComponent(location.anchor));
            return location.value;
          }),
        );
      },
    )
    .get(
      '/v1/posts/:id/fic',
      {
        params,
        query: strictContentSchema(FicDisclosureSchema),
        response: {
          200: withHeaders(strictContentSchema(FicPostSchema), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'post.fic',
          description:
            'Read a protected Fic card or explicitly reveal the selected revision or later remark. Only an authorized account can see a Post. Other readers receive 404.',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:read',
          'x-private-response': true,
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new ProblemError('not_found');
        const context = { actor, deadline: job.deadline };
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await readFicPost(dependencies, context, await containingThread(id, context), id, query);
            session.record(sessionComponent(result.anchor));
            return result.value;
          }),
        );
      },
    )
    .get(
      '/v1/posts/:id',
      {
        params,
        response: {
          200: withHeaders(strictContentSchema(ContributedPostResponseSchema()), {
            ...sessionHeader(),
            etag: t.Optional(t.String()),
          }),
          ...readFailures(),
        },
        detail: {
          operationId: 'post.get',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) =>
        contentOperation(() =>
          admission.run('normal', job, async () => {
            const context = { actor, deadline: job.deadline };
            let finish!: Parameters<RetainContentRead<PostEntry>>[0];
            const post = await readContributedPost(
              dependencies,
              await containingThread(id, context),
              id,
              context,
              (current) => {
                finish = current;
              },
            );
            session.record(sessionComponent(post.anchor));
            if (!isErasedPlaceholder(post.value)) set.headers.etag = JSON.stringify(post.value.revisionId);
            const [personal] = await withViewerReactions(dependencies, actor, [post.value], 'post', job.deadline);
            if (!personal) throw new ProblemError('not_found');
            const counted = await withReactionCounts(dependencies, [personal], job.deadline);
            const shown = counted.items[0];
            if (!shown) throw new ProblemError('not_found');
            const final = await finish();
            if (!final.value) throw new ProblemError('not_found');
            session.record(sessionComponent(final.anchor));
            if (actor.kind === 'account') set.headers['cache-control'] = 'private, no-store';
            return {
              post:
                'authorId' in final.value
                  ? retainCurrentReactions(post.value, shown)
                  : retainCurrentReactions(final.value, shown),
            };
          }),
        ),
    )
    .get(
      '/v1/threads/:id/reading-page',
      {
        params,
        query: ReadingPageQuerySchema,
        response: {
          200: withHeaders(ReadingPageResponseSchema(), sessionHeader()),
          ...readFailures(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          413: problemSchema('content_too_large'),
        },
        detail: {
          operationId: 'thread.reading_page',
          description:
            'Read a current thread opening and one bounded reply page with current document image presentations, confirmed conversation activity, viewer state and mounted actions.',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, request, admission, job, session, set }) => {
        if (new TextEncoder().encode(request.url).byteLength > READING_PAGE_REQUEST_BYTES)
          throw new ProblemError('content_too_large');
        existingId(id);
        if (actor.kind === 'account') set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            // Only the composed reader advertises a restartable cursor. Raw Post lists keep invalid_request.
            const result = await withReadingPagePlans(dependencies.pool, () =>
              readContentReadingPage(dependencies, id, actor, job.deadline, query.cursor, query.sort),
            ).catch((error: unknown) => {
              if (error instanceof InvalidThreadPostCursorError) throw new ProblemError('invalid_cursor');
              throw error;
            });
            set.headers['cache-control'] = 'private, no-store';
            for (const anchor of result.anchors) session.record(sessionComponent(anchor));
            return result.value;
          }),
        );
      },
    )
    .post(
      customMethod('/v1/posts/:id', 'restore'),
      {
        params,
        headers: commandHeaders(),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          409: problemSchema('conflict', { existingThreadId: t.Optional(t.String({ format: 'uuid' })) }),
          ...writeFailures(),
        },
        detail: {
          operationId: 'post.restore',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:delete',
          'x-replay-authorization': 'self-account-read',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        await contentOperation(async () => {
          const result = await admission.run('normal', job, async () => {
            try {
              return await restorePost(dependencies, actor, id, requestContext(request, job.deadline, dependencies));
            } catch (error) {
              if (!(error instanceof ReviewConflictError)) throw error;
              const reference = await readCurrentRestorationConflict(dependencies, id, {
                actor,
                deadline: job.deadline,
              });
              throw new ProblemError('conflict', { ...(reference ? { extensions: reference } : {}) });
            }
          });
          session.record(result);
          set.status = 204;
        });
      },
    )
    .delete(
      '/v1/posts/:id',
      {
        params,
        headers: commandHeaders(),
        response: { 204: withHeaders(t.Void(), sessionHeader()), ...writeFailures() },
        detail: {
          operationId: 'post.delete',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:delete',
          'x-replay-authorization': 'self-account-read',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        existingId(id);
        const context = requestContext(request, job.deadline, dependencies);
        try {
          const result = await admission.run('normal', job, () =>
            softDeletePost(
              { ...dependencies, access: postEraseReceiptAccess(dependencies.access) },
              actor,
              { postId: id, reason: 'Author deletion' },
              context,
            ),
          );
          session.record(result);
          set.status = 204;
        } catch (error) {
          if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
          throw error;
        }
      },
    )
    .post(
      '/v1/posts/:id/revisions',
      {
        params,
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: reviseHeaders(),
        body: revisionInput(),
        response: {
          200: withHeaders(postResponse().wire, sessionHeader()),
          ...postingFailures(),
          409: problemSchema('media_unavailable', 'thread_locked', 'conflict'),
          412: problemSchema('precondition_failed'),
        },
        detail: {
          operationId: 'post.revise',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:revise',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const context = requestContext(request, job.deadline, dependencies);
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const readContext = { actor, deadline: job.deadline };
            const threadId = await containingThread(id, readContext);
            const result = await revisePost(
              dependencies,
              actor,
              {
                ...body,
                threadId,
                itemId: id,
                expectedRevisionId: expectedRevision(request.headers.get('if-match')),
              },
              context,
            );
            applied();
            const post = await exactPost(
              result.value.threadId,
              result.value.itemId,
              readContext,
              result.value.revisionId,
              result.replayed ? result.value.revisionId : undefined,
            );
            session.record(result);
            session.record(sessionComponent(post.anchor));
            return { post: post.value };
          }),
        );
      },
    )
    .post(
      customMethod('/v1/posts/:id', 'reapplyBlock'),
      {
        params,
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: blockRevisionInput(),
        response: {
          200: withHeaders(postResponse().wire, sessionHeader()),
          ...postingFailures(),
          409: problemSchema('media_unavailable'),
          412: problemSchema('precondition_failed'),
        },
        detail: {
          operationId: 'post.reapply_block',
          description: 'Reapply an exact saved top-level block to the owning draft if that block is unchanged.',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'post:revise',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        const context = requestContext(request, job.deadline, dependencies);
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const readContext = { actor, deadline: job.deadline };
            const threadId = await containingThread(id, readContext);
            const result = await reapplyPostBlock(dependencies, actor, { threadId, itemId: id, block: body }, context);
            applied();
            const post = await exactPost(
              result.value.threadId,
              result.value.itemId,
              readContext,
              result.value.revisionId,
              result.replayed ? result.value.revisionId : undefined,
            );
            session.record(result);
            session.record(sessionComponent(post.anchor));
            return { post: post.value };
          }),
        );
      },
    )
    .get(
      '/v1/posts/:id/revisions',
      {
        params,
        query: ContentPageQuerySchema,
        response: {
          200: withHeaders(revisionPageResponse(), { ...sessionHeader(), 'cache-control': t.Optional(t.String()) }),
          ...readFailures(),
        },
        detail: {
          operationId: 'post.history',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session, set }) =>
        contentOperation(() =>
          admission.run('normal', job, async () => {
            set.headers['cache-control'] = 'private, no-store';
            const context = { actor, deadline: job.deadline };
            const threadId = await measurePostHistoryPhase('containing_thread', () => containingThread(id, context));
            const page = await readContentHistoryPage(
              dependencies,
              threadId,
              id,
              actor,
              job.deadline,
              query.cursor,
              query.limit ?? 20,
            );
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            return { revisions: page.revisions, next: page.next, page: page.page } satisfies Static<
              ReturnType<typeof RevisionPageResponseSchema>
            >;
          }),
        ),
    )
    .get(
      '/v1/posts/:id/revision-headers',
      {
        params,
        query: ContentPageQuerySchema,
        response: {
          200: withHeaders(revisionHeadersResponse(), { ...sessionHeader(), 'cache-control': t.Optional(t.String()) }),
          ...readFailures(),
        },
        detail: {
          operationId: 'post.history_metadata',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session, set }) =>
        contentOperation(() =>
          admission.run('normal', job, async () => {
            set.headers['cache-control'] = 'private, no-store';
            const context = { actor, deadline: job.deadline };
            const threadId = await containingThread(id, context);
            const page = await listPostRevisionHeaders(
              dependencies,
              threadId,
              id,
              context,
              query.cursor,
              query.limit ?? 20,
            );
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            return { revisions: page.revisions, next: page.next } satisfies Static<
              ReturnType<typeof PostRevisionHeadersResponseSchema>
            >;
          }),
        ),
    )
    .get(
      '/v1/posts/:id/revisions/:revisionId',
      {
        params: t.Object({ id: t.String(), revisionId: t.String() }, { additionalProperties: false }),
        // This route historically admitted arbitrary query keys. Only the opt-in is constrained.
        query: t.Object({ editionIdentity: t.Optional(t.Literal('true')) }, { additionalProperties: true }),
        response: {
          200: withHeaders(
            strictContentSchema(
              t.Object(
                { ...PostResponseSchema().properties, editionIdentity: t.Optional(EditionSourceIdentitySchema) },
                { additionalProperties: false },
              ),
            ),
            { ...sessionHeader(), 'cache-control': t.Optional(t.String()) },
          ),
          ...readFailures(),
        },
        detail: {
          operationId: 'post.revision',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'post:read',
          security: readSecurity,
        },
      },
      async ({ params: { id, revisionId }, query, actor, admission, job, session, set }) =>
        contentOperation(() =>
          admission.run('normal', job, async () => {
            const context = { actor, deadline: job.deadline };
            if (query.editionIdentity === 'true') {
              set.headers['cache-control'] = 'private, no-store';
              const result = await readEditionSourceIdentity(dependencies, { postId: id, revisionId }, context);
              session.record(sessionComponent(result.anchor));
              return result.value;
            }
            const post = await exactPost(
              await containingThread(id, context),
              id,
              { ...context, translationRevisionId: revisionId },
              revisionId,
            );
            session.record(sessionComponent(post.anchor));
            return { post: post.value };
          }),
        ),
    )
    .post(
      '/v1/publication-places/:placeId/discussion-search',
      {
        params: t.Object({ placeId: t.String({ format: 'uuid' }) }, { additionalProperties: false }),
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        body: strictContentSchema(BoardSearchInput),
        response: {
          200: withHeaders(strictContentSchema(SelectionSearchResponse), sessionHeader()),
          ...directoryFailures(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          413: problemSchema('content_too_large'),
        },
        detail: {
          'x-private-response': true,
          operationId: 'publication_place.search_discussions',
          'x-read-only': true,
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'thread:read',
          'x-required-actions': ['thread:read', 'post:read'],
          security: readSecurity,
        },
      },
      async ({ params: { placeId }, body, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            searchBoardReplies(dependencies, { actor, deadline: job.deadline }, placeId, body, (anchor) =>
              session.record(sessionComponent(anchor)),
            ),
          ),
        );
      },
    )
    .get(
      '/v1/publication-places/:placeId/threads',
      {
        params: t.Object({ placeId: t.String({ format: 'uuid' }) }, { additionalProperties: false }),
        query: t.Object(
          {
            ...BoardThreadsQuerySchema().properties,
            kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
            includePublicReplies: t.Optional(t.Literal('1')),
          },
          { additionalProperties: false },
        ),
        response: {
          200: withHeaders(
            t.Object(
              {
                ...BoardThreadsResponseSchema().properties,
                placeId: t.String({ format: 'uuid' }),
                publicReplies: t.Optional(
                  t.Array(
                    t.Object(
                      {
                        threadId: ContentIdSchema,
                        status: t.Union([t.Literal('none'), t.Literal('present'), t.Literal('unavailable')]),
                      },
                      { additionalProperties: false },
                    ),
                    { maxItems: 25 },
                  ),
                ),
              },
              { additionalProperties: false },
            ),
            sessionHeader(),
          ),
          ...readFailures(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
        },
        detail: {
          operationId: 'publication_place.threads',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ params: { placeId }, query: { kind, ...query }, actor, admission, job, session, set }) =>
        contentOperation(() =>
          admission.run('normal', job, async () => {
            set.headers['cache-control'] = 'private, no-store';
            if (query.includePublicReplies && (kind !== 'discussion' || (query.limit ?? 20) > 20))
              throw new ProblemError('invalid_request');
            const policy = await readPublicationPolicy(dependencies.pool, { placeId, kind }, job.deadline);
            if (!policy) throw new ProblemError('not_found');
            const page = await listBoardThreads(dependencies, policy, { actor, deadline: job.deadline }, query);
            if (
              query.includePublicReplies &&
              (await readPublicationPolicy(dependencies.pool, { placeId, kind }, job.deadline)) !== policy
            )
              throw new ProblemError('not_found');
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            return {
              placeId,
              pinnedThreads: [...page.pinnedThreads] as ThreadView[],
              threads: [...page.entries] as ThreadView[],
              ...(page.questions === undefined ? {} : { questions: [...page.questions] }),
              ...(page.publicReplies === undefined ? {} : { publicReplies: [...page.publicReplies] }),
              next: page.nextCursor,
              rankRefreshedAt: page.rankRefreshedAt,
            };
          }),
        ),
    )
    .get(
      '/v1/accounts/:accountId/drafts',
      {
        params: t.Object({ accountId: t.String() }, { additionalProperties: false }),
        query: ownDraftQuery(),
        response: { 200: withHeaders(ownDraftResponse(), sessionHeader()), ...readFailures() },
        detail: {
          operationId: 'own_drafts.list',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId }, query, actor, admission, job, session, set }) => {
        existingId(accountId);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const page = await listOwnDrafts(
              dependencies,
              accountId,
              { actor, deadline: job.deadline },
              {
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
              },
            );
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            set.headers['cache-control'] = 'private, no-store';
            return { drafts: [...page.entries], next: page.nextCursor, state: page.state, viewer: page.viewer };
          }),
        );
      },
    )
    .get(
      '/v1/accounts/:accountId/drafts/:id',
      {
        params: t.Object({ accountId: t.String(), id: t.String() }, { additionalProperties: false }),
        query: t.Object({ threadId: t.String() }, { additionalProperties: false }),
        response: {
          200: withHeaders(postResponse().wire, { ...sessionHeader(), etag: t.String() }),
          ...readFailures(),
        },
        detail: {
          operationId: 'own_drafts.resume',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, id }, query, actor, admission, job, session, set }) => {
        existingId(accountId);
        existingId(id);
        existingId(query.threadId);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const post = await resumeOwnDraft(dependencies, accountId, query.threadId, id, {
              actor,
              deadline: job.deadline,
            });
            session.record(sessionComponent(post.anchor));
            if (!post.value || !('revisionId' in post.value)) throw new ProblemError('not_found');
            set.headers.etag = JSON.stringify(post.value.revisionId);
            set.headers['cache-control'] = 'private, no-store';
            return { post: post.value };
          }),
        );
      },
    )
    .get(
      '/v1/accounts/:accountId/threads',
      {
        params: t.Object({ accountId: t.String() }, { additionalProperties: false }),
        query: authorThreadsQuery(),
        response: { 200: withHeaders(authorThreadsResponse().wire, sessionHeader()), ...readFailures() },
        detail: {
          operationId: 'author_threads.list',
          'x-exposure': 'public',
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ params: { accountId }, query, actor, admission, job, session, set }) => {
        if (query.reviewSubjectId !== undefined || query.reviewPlaceId !== undefined)
          set.headers['cache-control'] = 'private, no-store';
        existingId(accountId);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const page = await listAuthorThreads(
              dependencies,
              accountId,
              { actor, deadline: job.deadline },
              {
                ...(query.order ? { order: query.order } : {}),
                kind: query.kind ?? 'discussion',
                ...(query.reviewSubjectId === undefined ? {} : { reviewSubjectId: query.reviewSubjectId }),
                ...(query.reviewPlaceId === undefined ? {} : { reviewPlaceId: query.reviewPlaceId }),
                ...(query.realmId === undefined ? {} : { realmId: query.realmId }),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
              },
            );
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            return {
              threads: [...page.entries],
              next: page.nextCursor,
              ...(page.actionSelection ? { actionSelection: page.actionSelection } : {}),
            };
          }),
        );
      },
    )
    .get(
      '/v1/accounts/:accountId/posts',
      {
        params: t.Object({ accountId: t.String() }, { additionalProperties: false }),
        query: authorPostsQuery(),
        response: { 200: withHeaders(authorPostsResponse().wire, sessionHeader()), ...readFailures() },
        detail: {
          operationId: 'author_posts.list',
          'x-exposure': 'public',
          'x-action': 'post:read',
          security: readSecurity,
        },
      },
      async ({ params: { accountId }, query, actor, admission, job, session }) => {
        existingId(accountId);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const page = await listAuthorPosts(
              dependencies,
              accountId,
              { actor, deadline: job.deadline },
              {
                ...(query.order ? { order: query.order } : {}),
                ...(query.realmId === undefined ? {} : { realmId: query.realmId }),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
              },
            );
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            return {
              posts: [...page.entries],
              next: page.nextCursor,
              ...(page.actionSelection ? { actionSelection: page.actionSelection } : {}),
            };
          }),
        );
      },
    )
    .get(
      '/v1/accounts/:accountId/external-identities/:linkId/contributions',
      {
        params: strictContentSchema(
          t.Object({ accountId: ContentIdSchema, linkId: ContentIdSchema }, { additionalProperties: false }),
        ),
        query: strictContentSchema(t.Object({ before: t.Optional(ContentIdSchema) }, { additionalProperties: false })),
        response: {
          200: t.Object(
            {
              items: t.Array(
                t.Object(
                  {
                    postId: ContentIdSchema,
                    threadId: ContentIdSchema,
                    revisionId: ContentIdSchema,
                    title: t.String(),
                    text: t.String(),
                    createdAt: t.String({ format: 'date-time' }),
                  },
                  { additionalProperties: false },
                ),
                { maxItems: 5 },
              ),
              next: t.Union([ContentIdSchema, t.Null()]),
            },
            { additionalProperties: false },
          ),
          ...readFailures(),
          403: problemSchema('forbidden'),
        },
        detail: {
          operationId: 'external_contribution.list',
          'x-action': 'account:read',
          'x-account-authority': 'self',
          'x-authority-resource-types': ['access.account'],
          'x-exposure': 'public',
          'x-private-response': true,
          security: [{ bearerAuth: [] }],
        },
      },
      ({ params, query, actor, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            listContributions(
              dependencies,
              { actor, deadline: job.deadline },
              params.accountId,
              params.linkId,
              query.before,
            ),
          ),
        );
      },
    )
    .post(
      '/v1/accounts/:accountId/external-identities/:linkId/contributions/:postId/claim',
      {
        params: strictContentSchema(
          t.Object(
            { accountId: ContentIdSchema, linkId: ContentIdSchema, postId: ContentIdSchema },
            { additionalProperties: false },
          ),
        ),
        headers: commandHeaders(),
        body: strictContentSchema(
          t.Object({ threadId: ContentIdSchema, revisionId: ContentIdSchema }, { additionalProperties: false }),
        ),
        response: {
          200: withHeaders(
            t.Object({ postId: ContentIdSchema, threadId: ContentIdSchema }, { additionalProperties: false }),
            sessionHeader(),
          ),
          ...writeFailures(),
          410: problemSchema('command_result_erased'),
        },
        detail: {
          operationId: 'external_contribution.claim',
          'x-action': 'account:update',
          'x-account-authority': 'self',
          'x-authority-resource-types': ['access.account'],
          'x-exposure': 'public',
          'x-private-response': true,
          security: [{ bearerAuth: [] }],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-body-limit': 1024,
        },
      },
      ({ params, body, actor, job, request, admission, set, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation((applied) =>
          admission.run('normal', job, async () => {
            const result = await claimContribution(
              dependencies,
              actor,
              { ...params, ...body },
              requestContext(request, job.deadline, dependencies),
            );
            applied();
            session.record(result);
            return result.value;
          }),
        );
      },
    )
    .post(
      '/v1/accounts/:accountId/contribution-actions',
      {
        params: t.Object({ accountId: t.String() }, { additionalProperties: false }),
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        body: strictContentSchema(AuthorContributionActionsInputSchema),
        response: {
          200: withHeaders(strictContentSchema(AuthorContributionActionsResponseSchema), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'author_contributions.actions',
          'x-read-only': true,
          'x-exposure': 'public',
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ params: { accountId }, body, actor, request, admission, job, session, set }) => {
        existingId(accountId);
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await readAuthorContributionActions(
              dependencies,
              accountId,
              body,
              actor,
              request,
              job.deadline,
            );
            for (const anchor of result.anchors) session.record(sessionComponent(anchor));
            return result.value;
          }),
        );
      },
    )
    .get(
      '/v1/subjects/:id/threads',
      {
        params,
        query: subjectThreadsQuery(),
        response: {
          200: withHeaders(subjectThreadsResponse().wire, sessionHeader()),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
          ...readFailures(),
          400: t.Union([problemSchema('invalid_request'), problemSchema('invalid_cursor')]),
        },
        detail: {
          operationId: 'subject_threads.list',
          description:
            'Read Subject openings in one place. Use kind=discussion and comments=1 for video comments only. Comment order defaults to newest and accepts oldest.',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session, set, request }) => {
        existingId(id);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const page = await listSubjectThreads(
              dependencies,
              id,
              { actor, deadline: job.deadline, languages: languageRanges(request.headers.get('accept-language')) },
              {
                place: query.place,
                kind: query.kind,
                ...(query.comments === '1' ? { comments: true as const } : {}),
                ...(query.sort ? { sort: query.sort } : {}),
                reviewQuery: {
                  ...(query.q === undefined ? {} : { q: query.q }),
                  ...(query.reviewTagId === undefined ? {} : { reviewTagId: query.reviewTagId }),
                  ...(query.ratingQuestionId === undefined ? {} : { ratingQuestionId: query.ratingQuestionId }),
                  ...(query.stars === undefined ? {} : { stars: query.stars as BookReviewStarBand }),
                },
                ...(query.following === '1' ? { following: true as const } : {}),
                ...(query.reviewTotal === '1' ? { includeReviewTotal: true as const } : {}),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
              },
            );
            session.record(sessionComponent(page.anchor));
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            varySubjectLabels(set.headers);
            if (actor.kind === 'account') set.headers['cache-control'] = 'private, no-store';
            return {
              entry: page.entry,
              threads: [...page.entries],
              next: page.nextCursor,
              context: page.context,
              ...(page.sort ? { sort: page.sort } : {}),
              ...(page.following ? { following: true as const } : {}),
              ...(page.reviewQuery ? { reviewQuery: page.reviewQuery } : {}),
              ...(page.reviewTags ? { reviewTags: page.reviewTags } : {}),
              ...(page.selectedReviewTagName ? { selectedReviewTagName: page.selectedReviewTagName } : {}),
              ...(page.reviewTotal ? { reviewTotal: page.reviewTotal } : {}),
              reactionsAsOf: page.reactionsAsOf,
            };
          }),
        );
      },
    )
    .post(
      '/v1/subjects/:id/community-search',
      {
        params,
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        body: strictContentSchema(SubjectSearchInput),
        response: {
          200: withHeaders(strictContentSchema(SelectionSearchResponse), sessionHeader()),
          ...directoryFailures(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          413: problemSchema('content_too_large'),
        },
        detail: {
          'x-private-response': true,
          operationId: 'subject_community.search_discussions',
          'x-read-only': true,
          'x-exposure': 'public',
          'x-action': 'subject:read',
          'x-required-actions': ['subject:read', 'thread:read', 'post:read'],
          security: readSecurity,
        },
      },
      async ({ params: { id }, body, actor, admission, job, session, set }) => {
        existingId(id);
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, () =>
            searchSubjectReplies(dependencies, { actor, deadline: job.deadline }, id, body, (anchor) =>
              session.record(sessionComponent(anchor)),
            ),
          ),
        );
      },
    )
    .get(
      '/v1/subjects/:id/community',
      {
        params,
        query: SubjectCommunityQuerySchema(),
        response: {
          200: withHeaders(subjectCommunityResponse(), sessionHeader()),
          ...readFailures(),
          400: t.Union([problemSchema('invalid_request'), problemSchema('invalid_cursor')]),
        },
        detail: {
          operationId: 'subject_community.list',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session, set, request }) => {
        existingId(id);
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const page = await listSubjectCommunity(
              dependencies,
              id,
              { actor, deadline: job.deadline, languages: languageRanges(request.headers.get('accept-language')) },
              {
                kind: query.kind ?? 'all',
                sort: query.sort ?? 'newest',
                ...(query.replyStatus ? { replyStatus: query.replyStatus } : {}),
                limit: query.limit === undefined ? 20 : Number(query.limit),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
              },
            );
            for (const anchor of page.anchors) session.record(sessionComponent(anchor));
            varySubjectLabels(set.headers);
            if (actor.kind === 'account') set.headers['cache-control'] = 'private, no-store';
            return { entries: page.entries, entry: page.entry, next: page.next };
          }),
        );
      },
    )
    .get(
      '/v1/sitemap/threads',
      {
        query: SitemapQuerySchema,
        transform: ({ query }) => {
          if ('issues' in sitemapQuery()['~standard'].validate(query)) throw new ProblemError('invalid_request');
        },
        response: { 200: sitemapThreadPage(), ...sitemapFailures() },
        detail: {
          operationId: 'sitemap_threads.list',
          description: SITEMAP_DESCRIPTION('threads'),
          'x-exposure': 'public',
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ query, admission, job }) =>
        contentOperation(() =>
          admission.run('normal', job, () => listSitemapThreads(dependencies, job.deadline, query)),
        ),
    )
    .put(
      '/v1/threads/:id/reaction',
      {
        params: t.Object({ id: t.String() }, { additionalProperties: false }),
        headers: commandHeaders(),
        body: reactionInput(),
        response: { 200: reactionResponse(), ...writeFailures() },
        detail: {
          operationId: 'thread.set_reaction',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'reaction:set',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        await writeReaction(dependencies, actor, 'thread', id, body.kind, request, admission, job, session);
        return { kind: body.kind };
      },
    )
    .delete(
      '/v1/threads/:id/reaction',
      {
        params: t.Object({ id: t.String() }, { additionalProperties: false }),
        headers: commandHeaders(),
        response: { 204: t.Void(), ...writeFailures() },
        detail: {
          operationId: 'thread.clear_reaction',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'reaction:set',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        await writeReaction(dependencies, actor, 'thread', id, null, request, admission, job, session);
        set.status = 204;
      },
    )
    .put(
      '/v1/posts/:id/reaction',
      {
        params: t.Object({ id: t.String() }, { additionalProperties: false }),
        headers: commandHeaders(),
        body: reactionInput(),
        response: { 200: reactionResponse(), ...writeFailures() },
        detail: {
          operationId: 'post.set_reaction',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'reaction:set',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        await writeReaction(dependencies, actor, 'post', id, body.kind, request, admission, job, session);
        return { kind: body.kind };
      },
    )
    .delete(
      '/v1/posts/:id/reaction',
      {
        params: t.Object({ id: t.String() }, { additionalProperties: false }),
        headers: commandHeaders(),
        response: { 204: t.Void(), ...writeFailures() },
        detail: {
          operationId: 'post.clear_reaction',
          'x-resource-types': ['content.post'],
          'x-exposure': 'public',
          'x-action': 'reaction:set',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        await writeReaction(dependencies, actor, 'post', id, null, request, admission, job, session);
        set.status = 204;
      },
    );

  const mounted = routes
    .get(
      '/v1/threads/:id/poll',
      {
        params,
        response: { 200: withHeaders(CommunityPollResponseSchema(), sessionHeader()), ...readFailures() },
        detail: {
          operationId: 'thread.read_poll',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await readThreadCommunityPoll(dependencies, id, actor, job.deadline);
            session.record(sessionComponent(result.anchor));
            return result.value;
          }),
        );
      },
    )
    .put(
      '/v1/threads/:id/poll/ballot',
      {
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        params,
        headers: commandHeaders(),
        body: strictContentSchema(CommunityPollBallotInputSchema),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          ...writeFailures(),
          409: problemSchema('conflict'),
          412: problemSchema('precondition_failed'),
        },
        detail: {
          operationId: 'thread.set_poll_ballot',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': COMMUNITY_POLL_VOTE_ACTION,
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, body, actor, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        await contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await mutateThreadCommunityPoll(
              dependencies,
              id,
              actor,
              body,
              requestContext(request, job.deadline, dependencies),
            );
            session.record(result);
            set.status = 204;
          }),
        );
      },
    )
    .post(
      customMethod('/v1/threads/:id/poll', 'close'),
      {
        params,
        headers: commandHeaders(),
        response: { 204: withHeaders(t.Void(), sessionHeader()), ...writeFailures() },
        detail: {
          operationId: 'thread.close_poll',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': COMMUNITY_POLL_CLOSE_ACTION,
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        await contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await mutateThreadCommunityPoll(
              dependencies,
              id,
              actor,
              null,
              requestContext(request, job.deadline, dependencies),
            );
            session.record(result);
            set.status = 204;
          }),
        );
      },
    )
    .get(
      '/v1/threads/:id/reply-lock',
      {
        params,
        response: {
          200: withHeaders(
            t.Object(
              { version: replyLockVersion, reason: replyLockReason, canManage: t.Boolean() },
              { additionalProperties: false },
            ),
            sessionHeader(),
          ),
          ...readFailures(),
        },
        detail: {
          operationId: 'thread.get_reply_lock',
          description: 'Read the current discussion reply policy and the viewer’s moderation capability.',
          'x-resource-types': ['content.thread'],
          'x-action': 'thread:read',
          'x-exposure': 'public',
          'x-private-response': true,
          security: readSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await readThreadReplyLock(dependencies, actor, id, { deadline: job.deadline });
            session.record(sessionComponent(result.anchor));
            return result.value;
          }),
        );
      },
    )
    .put(
      '/v1/threads/:id/reply-lock',
      {
        params,
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        headers: commandHeaders(),
        body: strictContentSchema(
          t.Object({ expectedVersion: replyLockVersion, reason: replyLockReason }, { additionalProperties: false }),
        ),
        response: { 204: withHeaders(t.Void(), sessionHeader()), ...writeFailures(), 409: problemSchema('conflict') },
        detail: {
          operationId: 'thread.set_reply_lock',
          description: 'Close a discussion to new replies with a public reason, or reopen its observed version.',
          'x-action': 'moderation:takedown',
          'x-rate-limit': writeRate(),
          'x-exposure': 'public',
          'x-private-response': true,
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        await contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await setThreadReplyLock(
              dependencies,
              actor,
              { threadId: id, ...body },
              requestContext(request, job.deadline, dependencies),
            );
            session.record(result);
            set.status = 204;
          }),
        );
      },
    )
    .get(
      '/v1/threads/:id/accepted-answer',
      {
        params,
        response: {
          200: withHeaders(
            t.Object(
              {
                selectionId: answerSelectionId,
                answer: answerReference,
                canChange: t.Optional(t.Literal(true)),
                writerOpening: t.Optional(
                  t.Object(
                    {
                      revisionId: t.String({ format: 'uuid' }),
                      securityRevision: t.String({ pattern: '^[1-9][0-9]*$' }),
                    },
                    { additionalProperties: false },
                  ),
                ),
                canClear: t.Optional(t.Literal(true)),
              },
              { additionalProperties: false },
            ),
            sessionHeader(),
          ),
          ...readFailures(),
        },
        detail: {
          operationId: 'thread.accepted_answer',
          description: 'Read the accepted reply revision under current discussion disclosure.',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'thread:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await readAcceptedAnswer(dependencies, id, actor, job.deadline);
            session.record(sessionComponent(result.anchor));
            return result.value;
          }),
        );
      },
    )
    .put(
      '/v1/threads/:id/accepted-answer',
      {
        parse: [parseBody, 'json'],
        transform: rejectOversized,
        params,
        headers: commandHeaders(),
        body: strictContentSchema(
          t.Object(
            { expectedSelectionId: answerSelectionId, answer: answerReference },
            { additionalProperties: false },
          ),
        ),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          ...writeFailures(),
          412: problemSchema('precondition_failed'),
        },
        detail: {
          operationId: 'thread.set_accepted_answer',
          description:
            'Choose an exact current reply revision or withdraw the observed selection as the author or moderator.',
          'x-authority-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': ACCEPTED_ANSWER_ACTION,
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, body, actor, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        set.headers['cache-control'] = 'private, no-store';
        await contentOperation(() =>
          admission.run('normal', job, async () => {
            const result = await setAcceptedAnswer(
              dependencies,
              id,
              actor,
              body,
              requestContext(request, job.deadline, dependencies),
            );
            session.record(result);
            set.status = 204;
          }),
        );
      },
    )
    .get(
      '/v1/me/thread-reading-positions',
      {
        query: t.Object({ cursor: t.Optional(positionCursor) }, { additionalProperties: false }),
        transform: ({ request }) => {
          const cursors = new URL(request.url).searchParams.getAll('cursor');
          if (cursors.length > 1 || cursors.some((cursor) => !cursor || cursor.length > 4096))
            throw new ProblemError('invalid_cursor');
        },
        response: {
          ...readFailures(),
          200: withHeaders(positionPage, sessionHeader()),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'thread.reading_positions',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const page = await contentOperation(() =>
          admission.run('normal', job, () =>
            listThreadReadingPositions(dependencies, actor, query.cursor, job.deadline),
          ),
        );
        for (const anchor of page.anchors) session.record(sessionComponent(anchor));
        return page.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/discussion-views',
      {
        params: t.Object({ accountId: ContentIdSchema }, { additionalProperties: false }),
        response: {
          ...readFailures(),
          200: withHeaders(DiscussionViewListSchema, sessionHeader()),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'discussion_view.list',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const page = await contentOperation(() =>
          admission.run('normal', job, () => listDiscussionViews(dependencies, actor, params.accountId, job.deadline)),
        );
        session.record(sessionComponent(page.anchor));
        return page.value;
      },
    )
    .put(
      '/v1/accounts/:accountId/discussion-views',
      {
        params: t.Object({ accountId: ContentIdSchema }, { additionalProperties: false }),
        headers: commandHeaders(),
        body: strictContentSchema(DiscussionViewChangeSchema),
        response: {
          ...writeFailures(),
          200: withHeaders(DiscussionViewReceiptSchema, sessionHeader()),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'discussion_view.change',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await contentOperation(() =>
          admission.run('normal', job, () =>
            changeDiscussionView(
              dependencies,
              actor,
              params.accountId,
              body,
              requestContext(request, job.deadline, dependencies),
            ),
          ),
        );
        session.record(result);
        return result.value;
      },
    )
    .get(
      '/v1/me/discussion-lists',
      {
        query: t.Object({ slot: t.Optional(t.String({ pattern: '^[1-8]$' })) }, { additionalProperties: false }),
        transform: ({ request }) => {
          const slots = new URL(request.url).searchParams.getAll('slot');
          if (slots.length > 1 || slots.some((value) => !/^[1-8]$/u.test(value)))
            throw new ProblemError('invalid_request');
        },
        response: {
          ...readFailures(),
          200: withHeaders(DiscussionListsSchema, sessionHeader()),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'discussion_list.list',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const slot = query.slot === undefined ? undefined : Number(query.slot);
        const page = await contentOperation(() =>
          admission.run('normal', job, () => readDiscussionLists(dependencies, actor, slot, job.deadline)),
        );
        session.record(sessionComponent(page.anchor));
        return page.value;
      },
    )
    .put(
      '/v1/me/discussion-lists',
      {
        headers: commandHeaders(),
        body: strictContentSchema(DiscussionListCommandSchema),
        response: {
          ...writeFailures(),
          204: withHeaders(t.Void(), sessionHeader()),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'discussion_list.set',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await contentOperation(() =>
          admission.run('normal', job, () =>
            setDiscussionList(dependencies, actor, body, requestContext(request, job.deadline, dependencies)),
          ),
        );
        session.record(result);
        set.status = 204;
      },
    )
    .get(
      '/v1/me/thread-read-frontiers',
      {
        query: t.Object({ cursor: t.Optional(positionCursor) }, { additionalProperties: false }),
        transform: ({ request }) => {
          const cursors = new URL(request.url).searchParams.getAll('cursor');
          if (cursors.length > 1 || cursors.some((cursor) => !cursor || cursor.length > 4096))
            throw new ProblemError('invalid_cursor');
        },
        response: {
          ...readFailures(),
          200: withHeaders(
            t.Object(
              {
                items: t.Array(ThreadFrontierItemSchema, { maxItems: FRONTIER_PAGE_SIZE }),
                next: t.Union([positionCursor, t.Null()]),
              },
              { additionalProperties: false },
            ),
            sessionHeader(),
          ),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'thread.read_frontiers',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const page = await contentOperation(() =>
          admission.run('normal', job, () => listThreadFrontiers(dependencies, actor, query.cursor, job.deadline)),
        );
        for (const anchor of page.anchors) session.record(sessionComponent(anchor));
        return page.value;
      },
    )
    .get(
      '/v1/threads/:id/read-frontier',
      {
        params,
        response: {
          ...readFailures(),
          200: withHeaders(ThreadReadFrontierSchema, sessionHeader()),
          403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        },
        detail: {
          operationId: 'thread.read_frontier',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await contentOperation(() =>
          admission.run('normal', job, () => readThreadFrontier(dependencies, actor, id, job.deadline)),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .put(
      '/v1/threads/:id/read-frontier',
      {
        params,
        headers: commandHeaders(),
        body: strictContentSchema(ThreadReadFrontierCommandSchema),
        response: {
          ...writeFailures(),
          204: withHeaders(t.Void(), sessionHeader()),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'thread.set_read_frontier',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await contentOperation(() =>
          admission.run('normal', job, () =>
            setThreadFrontier(dependencies, actor, id, body, requestContext(request, job.deadline, dependencies)),
          ),
        );
        session.record(result);
        set.status = 204;
      },
    )
    .get(
      '/v1/threads/:id/reading-position',
      {
        params,
        response: {
          200: withHeaders(
            t.Union([
              t.Object({ state: t.Literal('none') }, { additionalProperties: false }),
              t.Object({ state: t.Literal('restart') }, { additionalProperties: false }),
              t.Object({ state: t.Literal('saved'), postId: t.String() }, { additionalProperties: false }),
            ]),
            sessionHeader(),
          ),
          ...readFailures(),
        },
        detail: {
          operationId: 'thread.reading_position',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          readThreadReadingPosition(dependencies, actor, id, job.deadline),
        );
        session.record(sessionComponent(result.anchor));
        return result.value;
      },
    )
    .put(
      '/v1/threads/:id/reading-position',
      {
        params,
        headers: commandHeaders(),
        body: strictContentSchema(
          t.Object({ postId: t.Union([t.String(), t.Null()]) }, { additionalProperties: false }),
        ),
        response: { 204: withHeaders(t.Void(), sessionHeader()), ...writeFailures() },
        detail: {
          operationId: 'thread.set_reading_position',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          setThreadReadingPosition(dependencies, actor, id, body.postId, {
            idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
            deadline: job.deadline,
            requestId: dependencies.id(),
          }),
        );
        session.record(result);
        set.status = 204;
      },
    )
    .get(
      '/v1/threads/:id/watch',
      {
        params,
        response: {
          200: withHeaders(t.Object({ watching: t.Boolean() }, { additionalProperties: false }), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'thread.watch_state',
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'thread:watch',
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        try {
          const state = await admission.run('normal', job, () =>
            readThreadWatchState(dependencies, actor, id, job.deadline),
          );
          session.record(sessionComponent(state.anchor));
          set.headers['cache-control'] = 'private, no-store';
          return { watching: state.watching };
        } catch (error) {
          if (error instanceof ReadNotFoundError) throw new ProblemError('not_found');
          throw error;
        }
      },
    )
    .put(
      '/v1/threads/:id/watch',
      {
        params,
        response: { 204: withHeaders(t.Void(), sessionHeader()), ...readFailures() },
        detail: {
          operationId: 'thread.watch',
          'x-authority-resource-types': ['content.thread'],
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'thread:watch',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        try {
          const anchor = await admission.run('normal', job, () => watchThread(dependencies, actor, id, job.deadline));
          session.record(sessionComponent(anchor));
          set.status = 204;
        } catch (error) {
          if (error instanceof ReadNotFoundError) throw new ProblemError('not_found');
          throw error;
        }
      },
    )
    .delete(
      '/v1/threads/:id/watch',
      {
        params,
        response: { 204: t.Void(), ...readFailures() },
        detail: {
          operationId: 'thread.unwatch',
          'x-authority-resource-types': ['content.thread'],
          'x-resource-types': ['content.thread'],
          'x-exposure': 'public',
          'x-action': 'thread:watch',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        await admission.run('normal', job, () => unwatchThread(dependencies, actor, id));
        set.status = 204;
      },
    );
  // Both route registrations extend the same mounted application instance.
  return mounted as typeof mounted & typeof placeControls;
}

export function subjectReactionRoutes(routes: ReturnType<typeof createApp>, dependencies: Dependencies) {
  const subjectReactionKinds: ReadonlySet<string> = new Set(REACTION_KINDS);
  return routes
    .put(
      '/v1/subjects/:id/reaction',
      {
        params: t.Object({ id: t.String() }, { additionalProperties: false }),
        headers: commandHeaders(),
        body: subjectReactionInput(),
        response: { 200: subjectReactionResponse(), ...writeFailures() },
        detail: {
          operationId: 'subject.set_reaction',
          'x-exposure': 'public',
          'x-action': 'reaction:set',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        await writeReaction(dependencies, actor, 'subject', id, body.kind, request, admission, job, session);
        return { kind: body.kind };
      },
    )
    .delete(
      '/v1/subjects/:id/reaction',
      {
        params: t.Object({ id: t.String() }, { additionalProperties: false }),
        headers: commandHeaders(),
        response: { 204: t.Void(), ...writeFailures() },
        detail: {
          operationId: 'subject.clear_reaction',
          'x-exposure': 'public',
          'x-action': 'reaction:set',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        await writeReaction(dependencies, actor, 'subject', id, null, request, admission, job, session);
        set.status = 204;
      },
    )
    .get(
      '/v1/subjects/:id/reaction',
      {
        params,
        response: {
          200: withHeaders(subjectOwnReactionResponse(), sessionHeader()),
          308: withHeaders(SubjectReactionRedirectResponseSchema, { location: t.String() }),
          ...readFailures(),
        },
        detail: {
          operationId: 'subject.get_own_reaction',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: readSecurity,
        },
      },
      async ({ params: { id }, actor, admission, job, session, set, request }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        existingId(id);
        const route = routeOf(id);
        if (route === null) throw new ProblemError('not_found');
        const resource = { route, id };
        const check = await accessCheck(
          dependencies.access,
          actor,
          'subject:read',
          { ...resource, eligibility: subjectReadEligibility(resource) },
          { pool: dependencies.pool, deadline: job.deadline },
        );
        const state = await admission.run('normal', job, () =>
          within(job.deadline, () =>
            withConnection(dependencies.pool, async (connection) => {
              const client = deadlineClient(connection, job.deadline);
              try {
                await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
                const partition = await readPartition(client, partitionOf(route));
                const subject = await readSubjectVisibilityPoint(client, { route, subject_id: id });
                if (!partition || !subject || subject.visibility !== 'visible' || !(await check(client))) {
                  await client.query('COMMIT');
                  return null;
                }
                const redirect = await readSubjectRedirectHead(client, { route, subject_id: id });
                await client.query('COMMIT');
                return { partition, redirect: redirect?.target ?? null };
              } catch (error) {
                try {
                  await connection.query('ROLLBACK');
                } catch (rollbackError) {
                  discardConnection(connection, rollbackError as Error);
                }
                throw error;
              }
            }),
          ),
        );
        if (!state) throw new ProblemError('not_found');
        if (state.redirect) {
          set.status = 308;
          set.headers.location = `/v1/subjects/${state.redirect}/reaction${new URL(request.url).search}`;
          return { redirect: { from: id, to: state.redirect } };
        }
        session.record({
          partition: state.partition.partitionNo,
          epoch: state.partition.epoch,
          position: state.partition.position,
        });
        const viewer = await admission.run('normal', job, () =>
          withViewerReactions(dependencies, actor, [{ id }], 'subject', job.deadline),
        );
        const kind = viewer[0]?.viewerReaction ?? null;
        if (kind !== null && !subjectReactionKinds.has(kind)) throw new TypeError('Invalid subject reaction kind');
        set.headers['cache-control'] = 'no-cache';
        return { kind: kind as SubjectReactionKind | null };
      },
    );
}

async function writeReaction(
  dependencies: Dependencies,
  actor: Actor,
  targetKind: ReactionTarget['targetKind'],
  targetId: string,
  kind: ReactionKind | null,
  request: Request,
  admission: { run: (lane: 'normal', job: { deadline: number }, work: () => Promise<unknown>) => Promise<unknown> },
  job: { deadline: number },
  session: { record: (component: { partition: number; epoch: number; position: bigint }) => void },
  like?: 'private' | 'public' | null,
) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  existingId(targetId);
  const context = requestContext(request, job.deadline, dependencies);
  const enabled = dependencies.reactionSetEnabled ?? isReactionSetEnabled;
  if (kind !== null && !enabled(targetKind, kind)) throw new ProblemError('forbidden');
  const deps = {
    pool: dependencies.pool,
    access: dependencies.access,
    ...(dependencies.realmParticipation === undefined ? {} : { realmParticipation: dependencies.realmParticipation }),
    clock: dependencies.clock,
  };
  const target = { targetKind, targetId };
  await contentOperation(() =>
    admission.run('normal', job, async () => {
      const result =
        like !== undefined
          ? await changeLike(deps, actor, target, like, context)
          : kind === null
            ? await clearReaction(deps, actor, target, context, enabled(targetKind, 'like') ? null : true)
            : await setReaction(deps, actor, { ...target, kind }, context);
      if (result) session.record(result);
    }),
  );
}

export function likeRoutes(routes: ReturnType<typeof createApp>, deps: Dependencies) {
  const closed = { additionalProperties: false };
  const audience = t.Union([t.Literal('private'), t.Literal('public')]);
  const targetKind = t.Enum(REACTION_TARGET_FAMILIES);
  const id = t.String({ format: 'uuid' });
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const target = t.Object({ targetKind, id }, closed);
  const entry = t.Object(
    {
      targetKind,
      targetId: id,
      audience,
      title: t.Union([t.String(), t.Null()]),
      threadId: t.Union([id, t.Null()]),
    },
    closed,
  );
  const write = {
    params: target,
    headers: commandHeaders(),
    response: { 204: withHeaders(t.Void(), sessionHeader()), ...writeFailures() },
  };
  const detail = {
    'x-exposure': 'public',
    'x-action': 'reaction:set',
    'x-rate-limit': writeRate(),
    security: writeSecurity,
  };
  return routes
    .get(
      '/v1/likes',
      {
        query: t.Object(
          {
            accountId: t.Optional(id),
            audience: t.Optional(audience),
            cursor: t.Optional(cursor),
            targetId: t.Optional(id),
          },
          closed,
        ),
        response: {
          200: t.Object(
            { entries: t.Array(entry, { maxItems: LIKE_PAGE_SIZE }), nextCursor: t.Union([cursor, t.Null()]) },
            closed,
          ),
          ...readFailures(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          403: problemSchema('forbidden', 'platform_closed'),
        },
        detail: {
          operationId: 'content.list_likes',
          'x-exposure': 'public',
          'x-action': 'account:read_public_identity',
          'x-private-response': true,
          security: readSecurity,
        },
      },
      async ({ actor, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          listLikes(
            deps,
            actor,
            {
              ...(query.accountId && { accountId: query.accountId }),
              ...(query.audience && { audience: query.audience }),
              ...(query.cursor && { cursor: query.cursor }),
              ...(query.targetId && { targetId: query.targetId }),
            },
            job.deadline,
          ),
        );
      },
    )
    .put(
      '/v1/likes/:targetKind/:id',
      {
        ...write,
        body: t.Object({ audience: t.Optional(audience) }, closed),
        detail: { ...detail, operationId: 'content.set_like' },
      },
      async ({ actor, params, body, request, admission, job, session, set }) => {
        await writeReaction(
          deps,
          actor,
          params.targetKind,
          params.id,
          null,
          request,
          admission,
          job,
          session,
          body.audience ?? 'private',
        );
        set.status = 204;
      },
    )
    .delete(
      '/v1/likes/:targetKind/:id',
      {
        ...write,
        detail: { ...detail, operationId: 'content.clear_like' },
      },
      async ({ actor, params, request, admission, job, session, set }) => {
        await writeReaction(deps, actor, params.targetKind, params.id, null, request, admission, job, session, null);
        set.status = 204;
      },
    );
}
