import { ThreadPageCursorError } from './thread-page-errors';
export { isThreadPageCursorError } from './thread-page-errors';
import type { KernelClient, ReadingPageResponse } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { DocumentMentions } from '@rezics/editor/reader';
import { boardProblemCode } from './board-reading';
import { notFound } from '@tanstack/react-router';
import { readWithin } from '../kernel/read-deadline';
import type { VerificationConfig } from '../report/turnstile';
import type { SessionEnv } from '../session/client';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { boardRealmId, readBoardRealm, type BoardRealm } from './board-context';
import { sameThreadSlug, threadTitle } from './thread-href';
import { receiveThreadDocumentMedia, type ThreadDocumentMedia } from './document-media-read';
import { receiveThreadDocumentMentions } from './thread-document-mentions';
import {
  readingPageDocumentMentions,
  readingPageReviewContext,
  type ThreadDocumentMentions,
} from './thread-page-context';
import { readingConversationActivity, type ConversationActivityDisplay } from './activity';
import { threadPageOperation } from './thread-page-advice';

type ThreadResource = ReturnType<KernelClient['threads']>;
type BoardResource = ReturnType<KernelClient['audiences']>;
type Board = NonNullable<Awaited<ReturnType<BoardResource['get']>>['data']>['board'];
type Thread = NonNullable<Awaited<ReturnType<ThreadResource['get']>>['data']>;
type PostPage = NonNullable<Awaited<ReturnType<ThreadResource['posts']['get']>>['data']>;
export type ReadingPage = ReadingPageResponse;
export type ThreadPost = ReadingPage['thread']['firstPost'] | ReadingPage['replies']['items'][number];
export type ThreadPageAuthor = ReadingPage['authors']['items'][number];
export type ThreadPageObservation = Pick<
  ReadingPage,
  'target' | 'viewer' | 'query' | 'actions' | 'watch' | 'slowMode' | 'currentness' | 'reactionsAsOf' | 'reviewContext'
>;

type PageInput = { id: string; cursor?: string; post?: string; expectedReaderSubject?: string };
type CanonicalPageInput = PageInput & { expectedSlug: string };

export type ThreadSlugRedirect = { redirect: { id: string; title: string | null } };
export type AcceptedAnswerPreview = Readonly<{ postId: string; revisionId: string; excerpt: string | null }>;
export type AcceptedAnswerSelection = Readonly<{
  selectionId: string | null;
  answer: Pick<AcceptedAnswerPreview, 'postId' | 'revisionId'> | null;
  canClear?: true;
}>;

export type ThreadPublicationPlace = { id: string; kind: 'global' | 'realm'; audienceId: string | null };

export type LoadedThreadPage = {
  thread: Thread['thread'];
  board?: Board;
  realm?: BoardRealm;
  publicationPlace?: ThreadPublicationPlace;
  posts: Omit<PostPage, 'posts'> & { posts: ThreadPost[] };
  /** Present only on the installed composed current-page read. */
  composed?: ThreadPageObservation;
  conversationActivity?: ConversationActivityDisplay;
  acceptedAnswer?: AcceptedAnswerPreview;
  hasPoll?: true;
  acceptedAnswerSelection?: AcceptedAnswerSelection;
  authors: import('../identity/read').PageAuthors;
  mentions: DocumentMentions;
  mentionProjection?: ReadingPage['mentions'];
  documentMentions?: ThreadDocumentMentions;
  documentMedia?: ThreadDocumentMedia;
  documentMediaProjection?: ReadingPage['documentMedia'];
  reviewContext?: ReadingPage['reviewContext'];
  viewerId?: string;
  verification: VerificationConfig;
  linkedPostUnavailable?: boolean;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const answerAdviceTimeout = 10_000;

function threadPublicationPlace(thread: object): ThreadPublicationPlace | undefined {
  if (!('placeId' in thread) || typeof thread.placeId !== 'string' || !uuid.test(thread.placeId)) return;
  const audienceId = 'audienceId' in thread ? thread.audienceId : null;
  if (audienceId !== null && (typeof audienceId !== 'string' || !uuid.test(audienceId))) return;
  return { id: thread.placeId, kind: thread.placeId === PAGE_GLOBAL_CONTEXT ? 'global' : 'realm', audienceId };
}

/** Named place context uses the admitted thread's native placement. */
export async function readThreadPublicationContext(
  client: KernelClient,
  thread: { boardId?: string | null },
  authorization: string | null,
  signal: AbortSignal,
): Promise<Pick<LoadedThreadPage, 'board' | 'realm' | 'publicationPlace'>> {
  const publicationPlace = threadPublicationPlace(thread);
  if ('placeId' in thread && !publicationPlace) return {};
  const audienceId = publicationPlace ? publicationPlace.audienceId : thread.boardId;
  const boardRead = audienceId
    ? client
        .audiences({ id: audienceId })
        .get({
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { cache: 'no-store', signal },
        })
        .catch(() => null)
    : null;
  if (!publicationPlace) {
    const result = await boardRead;
    signal.throwIfAborted();
    const board = result?.data?.board;
    if (!board || board.id !== audienceId) return {};
    const realm = await readBoardRealm(client, boardRealmId(board), authorization);
    return { board, ...(realm ? { realm } : {}) };
  }
  const realmId = publicationPlace.kind === 'realm' ? publicationPlace.id : null;
  const [result, realm] = await Promise.all([boardRead, readBoardRealm(client, realmId, authorization)]);
  signal.throwIfAborted();
  const board = result?.data?.board;
  return {
    publicationPlace,
    ...(board && board.id === audienceId && boardRealmId(board) === realmId ? { board } : {}),
    ...(realm ? { realm } : {}),
  };
}

/** Admit only the exact answer projection supplied by the native reading page. */
function receiveAcceptedAnswer(page: ReadingPage): AcceptedAnswerPreview | null {
  if (
    page.thread.kind !== 'discussion' ||
    page.thread.firstPost.availability !== 'available' ||
    !('acceptedAnswer' in page)
  )
    return null;
  const value = page.acceptedAnswer;
  if (
    !value ||
    typeof value !== 'object' ||
    !('postId' in value) ||
    typeof value.postId !== 'string' ||
    !uuid.test(value.postId) ||
    value.postId === page.thread.firstPost.id ||
    !('revisionId' in value) ||
    typeof value.revisionId !== 'string' ||
    !uuid.test(value.revisionId) ||
    !('excerpt' in value) ||
    (value.excerpt !== null && (typeof value.excerpt !== 'string' || value.excerpt.length > 320))
  )
    return null;
  return { postId: value.postId, revisionId: value.revisionId, excerpt: value.excerpt };
}

/** Pair the visible answer with a private selection witness and current writer advice. */
async function readAcceptedAnswerSelection(
  client: KernelClient,
  page: ReadingPage,
  board: Board | undefined,
  realm: BoardRealm | undefined,
  preview: AcceptedAnswerPreview | null,
  session: { authorization: string | null; viewerId: string | undefined; signal: AbortSignal },
): Promise<AcceptedAnswerSelection | undefined> {
  const { thread, viewer } = page;
  const { authorization, viewerId, signal } = session;
  const opening = thread.firstPost;
  if (
    !authorization ||
    !viewerId ||
    viewer.kind !== 'account' ||
    viewer.id !== viewerId ||
    thread.kind !== 'discussion' ||
    opening.availability !== 'available'
  )
    return;

  const canReviseOpening =
    thread.authorId === viewerId &&
    opening.authorId === viewerId &&
    threadPageOperation(page, { kind: 'post', id: opening.id }, 'post.revise', opening) === 'available';
  const realmId = realm?.id ?? board?.realmId;
  const moderationTarget =
    board && realmId === null
      ? { type: 'content.board', id: board.id }
      : typeof realmId === 'string' && uuid.test(realmId)
        ? { type: 'community.realm', id: realmId }
        : undefined;
  if (!canReviseOpening && !moderationTarget) return;

  try {
    return await readWithin(
      async (readSignal) => {
        const options = { headers: { authorization }, fetch: { cache: 'no-store', signal: readSignal } } as const;
        const result = await client.threads({ id: thread.id })['accepted-answer'].get(options);
        readSignal.throwIfAborted();
        if (result.status !== 200 || !result.response || result.error || !result.data) return;
        const { selectionId, answer } = result.data;
        const canClear = 'canClear' in result.data && result.data.canClear === true && selectionId !== null;
        if (selectionId !== null && (typeof selectionId !== 'string' || !uuid.test(selectionId))) return;
        if (
          answer === null
            ? preview !== null
            : !answer ||
              !preview ||
              selectionId === null ||
              answer.postId !== preview.postId ||
              answer.revisionId !== preview.revisionId
        )
          return;

        if (!canReviseOpening && moderationTarget) {
          const advice = await client.viewerActions.post({ resources: [moderationTarget] }, options);
          const resources = advice.data?.resources;
          if (
            advice.status !== 200 ||
            !advice.response ||
            advice.error ||
            !Array.isArray(resources) ||
            resources.length !== 1
          )
            return;
          const resource = resources[0];
          const operation = moderationTarget.type === 'community.realm' ? 'realm.remove' : 'board.takedown';
          if (
            resource?.id !== moderationTarget.id ||
            resource.type !== moderationTarget.type ||
            !('viewerActions' in resource) ||
            !Array.isArray(resource.viewerActions) ||
            !resource.viewerActions.some(
              (entry) =>
                entry?.action === 'moderation:takedown' &&
                Array.isArray(entry.operations) &&
                entry.operations.includes(operation),
            )
          )
            return;
        }
        return {
          selectionId,
          answer: preview && { postId: preview.postId, revisionId: preview.revisionId },
          ...(canClear ? { canClear: true as const } : {}),
        };
      },
      signal,
      answerAdviceTimeout,
    );
  } catch {
    signal.throwIfAborted();
    return;
  }
}

function checkRead<T>(result: { error?: unknown; status?: number; data?: T | null }, resource: string): NonNullable<T> {
  if (result.error) {
    if (result.status === 404) throw notFound();
    throw new Error(`Kernel ${resource} read failed`);
  }
  return result.data as NonNullable<T>;
}

export function loadThreadPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  data: CanonicalPageInput,
  verification: VerificationConfig,
  credentialMode?: ReadCredentialMode,
): Promise<LoadedThreadPage | ThreadSlugRedirect>;
export function loadThreadPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  data: PageInput,
  verification: VerificationConfig,
  credentialMode?: ReadCredentialMode,
): Promise<LoadedThreadPage>;
export async function loadThreadPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  data: PageInput & { expectedSlug?: string },
  verification: VerificationConfig,
  credentialMode: ReadCredentialMode = 'session',
): Promise<LoadedThreadPage | ThreadSlugRedirect> {
  const signal = request.signal;
  signal.throwIfAborted();
  let authorization: string | null = null;
  let viewerId: string | undefined;
  if (credentialMode === 'session') {
    try {
      await prepareSession(request, sessionEnv);
      authorization = viewerCredential(request);
      viewerId = sessionSubject(request);
    } catch {
      // A page remains usable when the session credential cannot be read.
      authorization = null;
      viewerId = undefined;
    }
  }
  signal.throwIfAborted();
  if (data.expectedReaderSubject !== undefined && (!authorization || viewerId !== data.expectedReaderSubject))
    throw notFound();
  let linkedPostUnavailable = false;
  const readReadingPage = async () => {
    let cursor = data.cursor;
    if (data.post !== undefined) {
      const result = await client
        .threads({ id: data.id })
        .posts({ postId: data.post })
        .location.get({
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { cache: 'no-store', signal },
        });
      signal.throwIfAborted();
      if (result.status === 404) {
        linkedPostUnavailable = true;
        cursor = undefined;
      } else {
        const location = checkRead<{ cursor: string | null }>(result, 'post location');
        if (!location || (location.cursor !== null && typeof location.cursor !== 'string'))
          throw new Error('Invalid kernel post location');
        cursor = location.cursor ?? undefined;
      }
    }
    const options = {
      ...(cursor === undefined ? {} : { query: { cursor } }),
      ...(authorization ? { headers: { authorization } } : {}),
    };
    return client.threads({ id: data.id })['reading-page'].get({ ...options, fetch: { cache: 'no-store', signal } });
  };
  let readingPageRead = data.expectedSlug === undefined ? readReadingPage() : undefined;
  if (data.expectedSlug !== undefined) {
    const threadResult = await client.threads({ id: data.id }).get({
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { cache: 'no-store', signal },
    });
    signal.throwIfAborted();
    const thread = checkRead<Thread>(threadResult, 'thread');
    if (thread.thread.id !== data.id) throw notFound();
    if (!sameThreadSlug(data.expectedSlug, thread.thread.title))
      return { redirect: { id: thread.thread.id, title: threadTitle(thread.thread) } };
  }
  readingPageRead ??= readReadingPage();
  const readingPageResult = await readingPageRead;
  signal.throwIfAborted();
  if (readingPageResult.status === 400 && boardProblemCode(readingPageResult.error) === 'invalid_cursor')
    throw new ThreadPageCursorError('invalid_cursor');
  const readingPage = checkRead<ReadingPage>(readingPageResult, 'thread reading page');
  const thread = readingPage.thread;
  if (thread.id !== data.id || readingPage.target.threadId !== data.id || readingPage.target.boardId !== thread.boardId)
    throw notFound();
  if (readingPage.viewer.kind === 'account' && (!authorization || readingPage.viewer.id !== viewerId))
    throw new Error('Kernel thread reading page viewer changed');
  if (data.expectedSlug !== undefined && !sameThreadSlug(data.expectedSlug, thread.title))
    return { redirect: { id: thread.id, title: threadTitle(thread) } };
  const posts: LoadedThreadPage['posts'] = {
    posts: [thread.firstPost, ...readingPage.replies.items],
    next: readingPage.replies.next,
  };
  const context = await readThreadPublicationContext(client, thread, authorization, signal);
  signal.throwIfAborted();
  if (
    data.post !== undefined &&
    !posts.posts.some((post) => post.id === data.post && post.availability === 'available')
  )
    linkedPostUnavailable = true;
  const mentionProjection = readingPage.mentions;
  const documentMediaProjection = readingPage.documentMedia;
  const mentions = receiveThreadDocumentMentions(mentionProjection, posts.posts);
  const documentMentions = readingPageDocumentMentions(readingPage);
  const documentMedia = receiveThreadDocumentMedia(documentMediaProjection, posts.posts);
  const reviewContext = readingPageReviewContext(readingPage);
  signal.throwIfAborted();
  // Only identities named by readable posts can enter this page's byline map.
  const disclosed = new Set(posts.posts.flatMap((post) => (post.availability === 'available' ? [post.authorId] : [])));
  const authors =
    readingPage.authors.state === 'current' && readingPage.currentness.authors === 'current'
      ? Object.fromEntries(
          readingPage.authors.items.filter((author) => disclosed.has(author.id)).map((author) => [author.id, author]),
        )
      : null;
  const acceptedAnswer = receiveAcceptedAnswer(readingPage);
  const acceptedAnswerSelection = await readAcceptedAnswerSelection(
    client,
    readingPage,
    context.board,
    context.realm,
    acceptedAnswer,
    {
      authorization,
      viewerId,
      signal,
    },
  );
  signal.throwIfAborted();
  const { target, viewer, query, actions, watch, slowMode, currentness, reactionsAsOf } = readingPage;
  return {
    authors,
    composed: {
      target,
      viewer,
      query,
      actions,
      watch,
      slowMode,
      currentness,
      reactionsAsOf,
      ...(reviewContext ? { reviewContext } : {}),
    },
    conversationActivity: readingConversationActivity(readingPage),
    ...(acceptedAnswer ? { acceptedAnswer } : {}),
    ...(readingPage.hasPoll === true && thread.kind === 'discussion' && thread.firstPost.availability === 'available'
      ? { hasPoll: true as const }
      : {}),
    ...(acceptedAnswerSelection ? { acceptedAnswerSelection } : {}),
    mentions,
    mentionProjection,
    documentMentions,
    documentMedia,
    documentMediaProjection,
    reviewContext: readingPage.reviewContext,
    thread,
    ...context,
    posts,
    ...(readingPage.viewer.kind === 'account' && readingPage.viewer.id === viewerId ? { viewerId } : {}),
    verification,
    ...(data.post === undefined ? {} : { linkedPostUnavailable }),
  };
}
