import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { reactionKinds } from '@rezics/ui/reactions';
import { fromPlainText } from '@rezics/document';
import { QueryClientContext, type QueryKey } from '@tanstack/react-query';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useLocation, useRouter } from '@tanstack/react-router';
import type { ThreadReadingPost } from '../routes/threads/$id_.$slug';
import { admittedPollDirectoryReturn, pollDirectoryAnchor } from '../community/realm-community/polls-address';
import { currentPollDirectoryViewer, usePollDirectoryAdmission } from '../community/realm-community/polls-admission';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { PageAuthors } from '../identity/read';
import type { SessionState } from '../session/state';
import { readReplyParent } from './reads';
import { rememberThreadSlug, threadLocation, threadPostsHeadingId, threadSearch } from './thread-href';
import { boardReturnMatches } from './board-navigation';
import { recordAcceptedAnswerBoardReturn } from './accepted-answer-board-return';
import type { ThreadSubject } from './subjects';
import type { LoadedThreadPage, ThreadPost } from './thread-page';
import type { readThreadPersonal } from './reads';
import { ReplyParentReader } from './reply-context';
import { ConversationBranches, conversationPostElement } from './conversation-branches';
import { conversationPageModel } from './conversation-page-model';
import { threadPageViewerMatches } from './thread-page-advice';
import { replyToThread } from './actions';
import { csrfHeaders, draftFetch } from './composer';
import { ThreadReplyComposer } from './reply-context-composer';
import { AuthorErasureEntry } from './author-erasure-entry';
import { authorErasureSessionIsReady, authorErasureSessionSource } from './author-erasure-lifetime';
import { ThreadActivity } from './thread-activity/view';
import { conversationActivity } from './activity';
import type { SlowModeVisitOwner } from './slow-mode/contract';
import { mentionsForThreadPost } from './thread-page-context';
import { AcceptedAnswerCard } from './accepted-answer-card';
import { CommunityPoll } from './community-poll';
import { useAcceptedAnswerCommand } from './accepted-answer-command';

export type ThreadReadingPage = LoadedThreadPage & {
  authors: PageAuthors;
  subjects: ThreadSubject[];
  provenanceSubjects: ThreadSubject[];
  now: string;
};
export type ThreadReadingPersonal = Awaited<ReturnType<typeof readThreadPersonal>> & { idempotencyKey: string };
export type ThreadPageRefreshReason = 'discussion-title';

function PollDirectoryReturn({ href, current }: { href: string; current: () => boolean }) {
  const admission = usePollDirectoryAdmission();
  const client = useContext(QueryClientContext);
  const viewer = admission === 'available' ? currentPollDirectoryViewer(client) : undefined;
  if (!viewer) return null;
  return (
    <a
      data-slot="realm-polls-return"
      href={href}
      className="inline-flex min-h-8 items-center rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
      onClick={(event) => {
        if (!current() || !currentPollDirectoryViewer(client, viewer)) event.preventDefault();
      }}
    >
      {m.realm_polls_return()}
    </a>
  );
}

export function focusThreadPostLocation(
  hash: string,
  threadId: string,
  posts: ThreadPost[],
  list: HTMLOListElement | null,
  pageCurrent: boolean,
  isPageCallbackCurrent?: () => boolean,
) {
  if (!pageCurrent || isPageCallbackCurrent?.() === false) return;
  const fragment = hash.replace(/^#/, '');
  if (!fragment.startsWith('post-')) return;
  const id = fragment.slice('post-'.length);
  if (!posts.some((post) => post.id === id && post.availability === 'available')) return;
  if (
    !list ||
    list.id !== `thread-${threadId}` ||
    list.hasAttribute('inert') ||
    list.getAttribute('aria-hidden') === 'true'
  )
    return;
  const HTMLElementConstructor = list.ownerDocument.defaultView?.HTMLElement;
  const target = conversationPostElement(list, fragment);
  if (!HTMLElementConstructor || !(target instanceof HTMLElementConstructor)) return;
  target.scrollIntoView({ block: 'start' });
  target.focus({ preventScroll: true });
}

/** Remove obsolete page disclosure while keeping each keyed post component mounted for local drafts. */
function redactThreadReadingPage(page: ThreadReadingPage): ThreadReadingPage {
  const empty = fromPlainText('', 'blocks');
  const threadRecord = page.thread as typeof page.thread & { authorId?: string };
  const { authorId: _threadAuthor, firstPost, subjectIds: _subjectIds, ...threadFields } = threadRecord;
  const {
    authorId: _openingAuthor,
    revisedAt: _openingRevisedAt,
    revisionId: _openingRevisionId,
    sha256: _openingSha256,
    mediaIds: _openingMediaIds,
    subjectIds: _openingSubjectIds,
    subjectId: _openingSubjectId,
    body: _openingBody,
    ...openingFields
  } = firstPost as typeof firstPost & {
    authorId?: string;
    revisedAt?: string;
    revisionId?: string;
    sha256?: string | null;
    mediaIds?: string[];
    subjectIds?: string[];
    subjectId?: string;
    body?: unknown;
  };
  void [
    _threadAuthor,
    _subjectIds,
    _openingAuthor,
    _openingRevisedAt,
    _openingRevisionId,
    _openingSha256,
    _openingMediaIds,
    _openingSubjectIds,
    _openingSubjectId,
    _openingBody,
  ];
  const safeThread = {
    ...threadFields,
    title: null,
    firstPost: { ...openingFields, body: empty },
  } as typeof page.thread;
  const safePosts = page.posts.posts.map((post) => {
    if (post.availability !== 'available') return post;
    const value = post as typeof post & {
      authorId?: string;
      revisedAt?: string;
      revisionId?: string;
      sha256?: string | null;
      mediaIds?: string[];
      body?: unknown;
    };
    const {
      authorId: _postAuthor,
      revisedAt: _revisedAt,
      revisionId: _revisionId,
      body: _body,
      mediaIds: _mediaIds,
      ...safePost
    } = value;
    void [_postAuthor, _revisedAt, _revisionId, _body, _mediaIds];
    return { ...safePost, body: empty, mediaIds: [], sha256: null } as unknown as typeof post;
  });
  const {
    board: _board,
    realm: _realm,
    publicationPlace: _publicationPlace,
    documentMedia: _documentMedia,
    documentMediaProjection: _documentMediaProjection,
    mentionProjection: _mentionProjection,
    reviewContext: _reviewContext,
    documentMentions: _documentMentions,
    composed: _composed,
    conversationActivity: _activity,
    acceptedAnswer: _acceptedAnswer,
    hasPoll: _hasPoll,
    acceptedAnswerSelection: _acceptedAnswerSelection,
    ...safePage
  } = page;
  void [
    _board,
    _realm,
    _publicationPlace,
    _documentMedia,
    _documentMediaProjection,
    _mentionProjection,
    _reviewContext,
    _documentMentions,
    _composed,
    _activity,
    _acceptedAnswer,
    _hasPoll,
    _acceptedAnswerSelection,
  ];
  return {
    ...safePage,
    thread: safeThread,
    posts: { ...page.posts, posts: safePosts },
    mentions: {},
    authors: {},
    subjects: [],
    provenanceSubjects: [],
  };
}

/** The real reading region; native commands, one composer and immutable revision views stay together. */
export function ThreadReading({
  page: sourcePage,
  pageCurrent = true,
  pageCallbackRevision = '0:0',
  isPageCallbackCurrent = () => true,
  readAuthority,
  historyReadAuthority,
  preserveHistoryOnConnect = false,
  activityQueryKey,
  personal,
  session,
  readerSubject,
  returnTo,
  renderHeader,
  onMutation,
  onPageRefresh,
  onPostIdsChange,
  Post,
  signedOut,
  authorErasure,
}: {
  page: ThreadReadingPage;
  pageCurrent?: boolean;
  pageCallbackRevision?: string;
  isPageCallbackCurrent?: () => boolean;
  readAuthority?: object;
  historyReadAuthority?: object;
  preserveHistoryOnConnect?: boolean;
  activityQueryKey?: QueryKey;
  Post: typeof ThreadReadingPost;
  signedOut: ReactNode;
  personal: ThreadReadingPersonal | undefined;
  session: SessionState | 'unknown';
  readerSubject?: string | null | undefined;
  returnTo: string;
  renderHeader: (title: string | null, page: ThreadReadingPage) => ReactNode;
  onMutation: () => Promise<void>;
  onPageRefresh: (reason?: ThreadPageRefreshReason) => Promise<ThreadReadingPage | undefined>;
  onPostIdsChange?: (ids: string[]) => void;
  authorErasure?: Omit<ComponentProps<typeof AuthorErasureEntry>, 'threadId'>;
}) {
  const location = useLocation();
  const router = useRouter();
  const { boardReturn, pollReturn, subjectReturn } = threadSearch(location.search);
  const [reading, setReading] = useState({ source: sourcePage, page: sourcePage, redacted: false });
  // Replace the complete disclosure together, including bylines, media, placement and title.
  let page: ThreadReadingPage;
  if (!pageCurrent) {
    const current = reading.source === sourcePage ? reading.page : sourcePage;
    if (reading.source !== sourcePage || !reading.redacted)
      setReading({ source: sourcePage, page: redactThreadReadingPage(current), redacted: true });
    page = reading.source === sourcePage && reading.redacted ? reading.page : redactThreadReadingPage(current);
  } else {
    page = reading.source === sourcePage && !reading.redacted ? reading.page : sourcePage;
    if (reading.source !== sourcePage || reading.redacted)
      setReading({ source: sourcePage, page: sourcePage, redacted: false });
  }
  const {
    thread,
    realm,
    posts,
    authors,
    provenanceSubjects,
    verification,
    mentions: currentMentions,
    now,
    documentMedia,
  } = page;
  const postList = useRef<HTMLOListElement>(null);
  const permalinkPage = useRef({ posts: posts.posts, threadId: thread.id, pageCurrent, isPageCallbackCurrent });
  permalinkPage.current = { posts: posts.posts, threadId: thread.id, pageCurrent, isPageCallbackCurrent };
  useEffect(() => {
    const current = permalinkPage.current;
    focusThreadPostLocation(
      location.hash,
      current.threadId,
      current.posts,
      postList.current,
      current.pageCurrent,
      current.isPageCallbackCurrent,
    );
  }, [location]);
  const displayTitle = thread.title;
  function setPosts(update: (posts: ThreadReadingPage['posts']) => ThreadReadingPage['posts']) {
    setReading((current) => {
      const { acceptedAnswer, acceptedAnswerSelection, ...page } = current.page;
      const posts = update(page.posts);
      const removed = posts.posts.some(
        (post) =>
          post.availability !== 'available' &&
          (post.id === page.thread.firstPost.id || post.id === acceptedAnswer?.postId),
      );
      return {
        ...current,
        page: {
          ...page,
          posts,
          ...(acceptedAnswer && !removed ? { acceptedAnswer } : {}),
          ...(acceptedAnswerSelection && !removed ? { acceptedAnswerSelection } : {}),
        },
      };
    });
  }
  const [replyTarget, setReplyTarget] = useState<{ parentId: string | null; focusRequest: number }>({
    parentId: null,
    focusRequest: 0,
  });
  const replyTargetRef = useRef(replyTarget);
  replyTargetRef.current = replyTarget;
  const slowModeSourceIdentity = useMemo(() => ({}), [page, pageCallbackRevision]);
  const slowModeSourceState = useRef({
    identity: slowModeSourceIdentity,
    pageCurrent,
    isCurrent: isPageCallbackCurrent,
  });
  slowModeSourceState.current = { identity: slowModeSourceIdentity, pageCurrent, isCurrent: isPageCallbackCurrent };
  const slowModeSource = useMemo(() => {
    const identity = slowModeSourceIdentity;
    let admitted = false;
    let retired = false;
    return {
      identity,
      current: () => {
        const state = slowModeSourceState.current;
        const current = state.identity === identity && state.pageCurrent && state.isCurrent();
        if (current) admitted = true;
        else if (admitted) retired = true;
        return current && !retired;
      },
    } satisfies SlowModeVisitOwner;
  }, [slowModeSourceIdentity]);
  const slowModeSelection = useMemo(() => {
    const identity = replyTarget;
    let admitted = false;
    let retired = false;
    return {
      identity,
      current: () => {
        const current = replyTargetRef.current === identity;
        if (current) admitted = true;
        else if (admitted) retired = true;
        return current && !retired;
      },
    } satisfies SlowModeVisitOwner;
  }, [replyTarget]);
  const [replyPending, setReplyPending] = useState(false);
  const branches = useMemo(() => conversationPageModel(thread.id, posts.posts), [thread.id, posts.posts]);
  const replyParents = useMemo(
    () => new Map([...branches.byId].map(([id, row]) => [id, posts.posts[row.index]!])),
    [branches, posts.posts],
  );
  // Private composed advice is consumed only while the session still says signed in.
  const currentPersonal = pageCurrent && session === 'signed-in' ? personal : undefined;
  const signedInViewer =
    session === 'signed-in' ? (currentPersonal?.viewerId ?? page.viewerId ?? readerSubject ?? undefined) : undefined;
  const observationMatches = !page.composed || threadPageViewerMatches(page.composed, signedInViewer ?? null);
  const comments = conversationActivity(page.conversationActivity);
  const replyAvailable =
    !page.composed ||
    (observationMatches &&
      page.composed.currentness.actions === 'current' &&
      page.composed.actions.state === 'current' &&
      page.composed.actions.reply.state === 'available');
  const retainedCommandAuthority = useRef<{
    session: SessionState | 'unknown';
    viewerId?: string | null;
    personalReady: boolean;
  }>(undefined);
  if (pageCurrent && session === 'signed-in' && signedInViewer && !retainedCommandAuthority.current)
    retainedCommandAuthority.current = {
      session,
      viewerId: signedInViewer,
      personalReady: true,
    };
  const commandAuthority = retainedCommandAuthority.current;
  const commandSession = pageCurrent ? session : (commandAuthority?.session ?? session);
  const commandViewerId = pageCurrent ? signedInViewer : commandAuthority?.viewerId;
  const commandPersonalReady = pageCurrent
    ? session !== 'signed-in' || currentPersonal !== undefined || Boolean(commandViewerId)
    : (commandAuthority?.personalReady ?? false);
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => authorErasureSessionSource(client), [client]);
  const sessionRevision = observation.snapshot();
  const parentScope = useMemo(
    () => ({}),
    [
      readAuthority,
      sourcePage,
      thread.id,
      posts.posts,
      authors,
      session,
      readerSubject,
      currentPersonal?.viewerId,
      page.viewerId,
      observation,
    ],
  );
  const currentParentScope = useRef(parentScope);
  currentParentScope.current = parentScope;
  const parentReader = useMemo(() => {
    if (session !== 'signed-in' && session !== 'signed-out') return undefined;
    const browserSession = observation.read();
    // Prepared standalone/server views retain explicit admission. A real browser client must be known and ready.
    if (client && typeof window !== 'undefined') {
      if (browserSession?.state !== session) return undefined;
      if (
        session === 'signed-in' &&
        (!browserSession.subject ||
          !browserSession.csrfToken ||
          (readerSubject != null && readerSubject !== browserSession.subject) ||
          (currentPersonal?.viewerId != null && currentPersonal.viewerId !== browserSession.subject) ||
          (page.viewerId !== undefined && page.viewerId !== browserSession.subject))
      )
        return undefined;
    }
    const credentialMode = session === 'signed-in' ? 'session' : 'anonymous';
    return new ReplyParentReader(
      thread.id,
      (parentId) => readReplyParent({ data: { threadId: thread.id, parentId, credentialMode } }),
      () => currentParentScope.current === parentScope && observation.snapshot() === sessionRevision,
    );
  }, [
    parentScope,
    observation,
    sessionRevision,
    client,
    session,
    thread.id,
    readerSubject,
    currentPersonal?.viewerId,
    page.viewerId,
  ]);
  const subscribeParentSession = useCallback(
    (notify: () => void) =>
      observation.subscribe(() => {
        parentReader?.current();
        notify();
      }),
    [observation, parentReader],
  );
  useSyncExternalStore(subscribeParentSession, observation.snapshot, observation.serverSnapshot);
  useLayoutEffect(() => {
    return parentReader?.connect();
  }, [parentReader]);
  const branchScope = useMemo(() => ({}), [parentScope, sessionRevision, pageCurrent]);
  const refreshScope = useMemo(
    () => ({}),
    [readAuthority, thread.id, thread.boardId, realm?.id, session, currentPersonal?.viewerId, pageCallbackRevision],
  );
  const currentRefresh = useRef(refreshScope);
  currentRefresh.current = refreshScope;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A private query can temporarily have no data when its post IDs change. Keep the local draft and intent mounted,
  // but expose no participation controls until current personal data is available again.
  const composer = useRef<{ viewerId: string | null; initialKey: string } | null>(null);
  if (currentPersonal && (!composer.current || composer.current.viewerId !== currentPersonal.viewerId)) {
    composer.current = { viewerId: currentPersonal.viewerId, initialKey: currentPersonal.idempotencyKey };
  }
  const summary = realm?.summary?.trim();
  useEffect(() => {
    if (isPageCallbackCurrent()) onPostIdsChange?.(posts.posts.map((post) => post.id));
  }, [posts.posts, onPostIdsChange, pageCallbackRevision]);

  function selectReplyParent(parentId: string | null) {
    if (replyPending) return;
    const next = { parentId, focusRequest: replyTargetRef.current.focusRequest + 1 };
    replyTargetRef.current = next;
    setReplyTarget(next);
  }
  function updatePost(post: ThreadPost) {
    if (!isPageCallbackCurrent()) return;
    setPosts((current) => ({ ...current, posts: current.posts.map((item) => (item.id === post.id ? post : item)) }));
  }
  async function refreshPage(reason?: ThreadPageRefreshReason) {
    if (!isPageCallbackCurrent()) throw new Error('Thread reader changed');
    const scope = currentRefresh.current;
    const updated = await onPageRefresh(reason);
    if (!mounted.current || currentRefresh.current !== scope || !isPageCallbackCurrent())
      throw new Error('Thread reader changed');
    if (!updated) throw new Error('Current thread page unavailable');
    setReading({ source: sourcePage, page: updated, redacted: false });
    return updated;
  }

  const selection = page.acceptedAnswerSelection;
  const answerViewer =
    pageCurrent && observationMatches && signedInViewer === page.viewerId ? signedInViewer : undefined;
  const answerSession = observation.read();
  const answerCsrf = authorErasureSessionIsReady(answerSession, answerViewer) ? answerSession.csrfToken : undefined;
  const writeVisit = useMemo(() => ({}), [thread.id, location.href, readAuthority, observation, sessionRevision]);
  const currentWriteVisit = useRef(writeVisit);
  currentWriteVisit.current = writeVisit;
  const [replyFollowUp, setReplyFollowUp] = useState<object>();
  // A reply can finish before the same visit's replacement caller connects.
  useEffect(() => {
    if (replyFollowUp === undefined) return;
    if (replyFollowUp !== writeVisit) {
      setReplyFollowUp(undefined);
      return;
    }
    if (!pageCurrent || !isPageCallbackCurrent()) return;
    setReplyFollowUp(undefined);
    void refreshPage().catch(() => {});
  });
  const answerOwner = useMemo(
    () =>
      selection && answerViewer && answerCsrf
        ? { selection, threadId: thread.id, viewerId: answerViewer, csrfToken: answerCsrf, scope: writeVisit }
        : undefined,
    [selection, answerViewer, answerCsrf, thread.id, writeVisit, pageCallbackRevision],
  );
  const pollReader =
    pageCurrent &&
    page.hasPoll &&
    observationMatches &&
    thread.kind === 'discussion' &&
    thread.firstPost.availability === 'available'
      ? answerViewer && answerCsrf
        ? { threadId: thread.id, viewerId: answerViewer, csrfToken: answerCsrf }
        : session === 'signed-out' && (!client || answerSession?.state === 'signed-out')
          ? { threadId: thread.id, viewerId: null }
          : null
      : null;
  const answerCommand = useAcceptedAnswerCommand(
    answerOwner,
    () => isPageCallbackCurrent() && observation.snapshot() === sessionRevision,
    async () => (await refreshPage()).acceptedAnswerSelection,
  );
  const answerFeedbackAtReply = posts.posts.some(
    (post) => post.id === answerCommand.feedbackPost && post.availability === 'available',
  );
  const clearAnswer =
    answerOwner?.selection.answer ||
    (answerOwner?.selection.canClear === true && answerOwner.selection.selectionId !== null) ? (
      <Button
        variant="outline"
        size="sm"
        className="h-auto min-h-7 max-w-full whitespace-normal"
        disabled={answerCommand.disabled}
        onClick={() => void answerCommand.send(null)}
      >
        {m.thread_answer_clear()}
      </Button>
    ) : null;
  const answerBoardReturn =
    boardReturn && boardReturnMatches(boardReturn, page.board?.id, getLocale()) ? boardReturn : undefined;
  function openAcceptedAnswer(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      !client ||
      !pageCurrent ||
      !isPageCallbackCurrent() ||
      !page.acceptedAnswer ||
      !page.board ||
      !answerBoardReturn
    )
      return;
    const href = event.currentTarget.getAttribute('href');
    if (!href) return;
    const token = recordAcceptedAnswerBoardReturn(client, page.acceptedAnswer, {
      href: answerBoardReturn,
      boardId: page.board.id,
      threadId: thread.id,
      locale: getLocale(),
      viewerId: page.viewerId ?? null,
    });
    if (!token) return;
    event.preventDefault();
    void router.navigate({ href, state: { acceptedAnswerOrigin: token } as never });
  }
  const directoryReturn = pageCurrent
    ? admittedPollDirectoryReturn(pollReturn, { locale: getLocale(), realmId: page.board?.realmId })
    : undefined;

  return (
    <article data-slot="thread-reading" className="mx-auto w-full min-w-0 text-foreground [overflow-wrap:anywhere]">
      <div
        className={
          summary
            ? 'mx-auto grid w-full min-w-0 max-w-[64.5rem] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]'
            : 'mx-auto w-full max-w-3xl'
        }
      >
        <div data-slot="thread-reading-column" className="mx-auto w-full min-w-0 max-w-3xl space-y-5">
          {renderHeader(displayTitle, page)}
          {pollReader ? (
            <CommunityPoll
              key={JSON.stringify([thread.id, pageCallbackRevision, sessionRevision, pollReader.viewerId])}
              owner={pollReader}
              focusOnOpen={!!directoryReturn && location.hash.replace(/^#/u, '') === pollDirectoryAnchor}
              isCurrent={() => isPageCallbackCurrent() && observation.snapshot() === sessionRevision}
            />
          ) : null}
          {directoryReturn ? <PollDirectoryReturn href={directoryReturn} current={isPageCallbackCurrent} /> : null}
          {pageCurrent && page.acceptedAnswer ? (
            <AcceptedAnswerCard
              answer={page.acceptedAnswer}
              locale={getLocale()}
              {...(answerBoardReturn ? { boardReturn: answerBoardReturn } : {})}
              onOpen={openAcceptedAnswer}
              action={clearAnswer}
            />
          ) : (
            clearAnswer
          )}
          <p
            role="status"
            data-slot="thread-answer-confirmation"
            className={answerCommand.confirmation ? 'text-sm text-foreground' : 'sr-only'}
          >
            {answerCommand.confirmation}
          </p>
          {answerFeedbackAtReply ? null : answerCommand.feedback}
          <ThreadActivity
            key={pageCallbackRevision}
            activity={page.conversationActivity}
            publication={page}
            queryKey={activityQueryKey}
            current={pageCurrent && observationMatches}
            isCurrent={isPageCallbackCurrent}
            onRetry={refreshPage}
          />
          <section aria-labelledby={threadPostsHeadingId} className="min-w-0 space-y-3">
            <ContentItemHeading
              level={2}
              id={threadPostsHeadingId}
              className="px-1 text-sm font-semibold text-muted-foreground"
            >
              {m.thread_posts_heading()}
            </ContentItemHeading>
            {posts.posts.length ? (
              <ConversationBranches
                model={branches}
                thread={{ id: thread.id, title: displayTitle }}
                openingPostId={thread.firstPost.id}
                scope={branchScope}
                current={pageCurrent}
                boardReturn={boardReturn}
                isCurrent={() => isPageCallbackCurrent() && (parentReader?.current() ?? true)}
                hash={location.hash}
                listRef={postList}
                renderPost={(row) => {
                  const post = posts.posts[row.index]!;
                  const firstPost = post.id === thread.firstPost.id;
                  const reply =
                    !firstPost && post.availability === 'available' && post.revisionId
                      ? { postId: post.id, revisionId: post.revisionId }
                      : undefined;
                  const selected = selection?.answer;
                  const alreadyAccepted =
                    selected?.postId === reply?.postId && selected?.revisionId === reply?.revisionId;
                  const reactionSource = firstPost ? thread : post;
                  const personalReaction = currentPersonal?.reactions[firstPost ? thread.id : post.id];
                  const composedReactionAvailable =
                    page.composed !== undefined &&
                    observationMatches &&
                    'viewerReaction' in reactionSource &&
                    reactionSource.viewerReaction !== undefined;
                  const reactionViewerAvailable = page.composed
                    ? composedReactionAvailable
                    : personalReaction?.state === 'ready';
                  const reactionValue =
                    page.composed &&
                    observationMatches &&
                    'viewerReaction' in reactionSource &&
                    reactionSource.viewerReaction !== undefined
                      ? reactionSource.viewerReaction
                      : page.composed
                        ? null
                        : personalReaction?.state === 'ready'
                          ? personalReaction.value
                          : null;
                  return (
                    <Post
                      anchorId={row.anchorId}
                      pageIndex={row.index}
                      post={post}
                      threadTitle={thread.title}
                      readAuthority={readAuthority}
                      historyReadAuthority={historyReadAuthority}
                      historySessionPending={session === 'unknown'}
                      {...(preserveHistoryOnConnect
                        ? { connectingHistoryPost: sourcePage.posts.posts[row.index]! }
                        : {})}
                      authors={authors}
                      composed={page.composed}
                      reactionFieldsAvailable={
                        !page.composed || ('reactions' in reactionSource && reactionSource.reactions !== undefined)
                      }
                      reactionViewerAvailable={reactionViewerAvailable}
                      mentions={
                        page.documentMentions
                          ? mentionsForThreadPost(page.documentMentions, post, row.index)
                          : currentMentions
                      }
                      documentMedia={documentMedia}
                      now={now}
                      viewerId={commandViewerId ?? undefined}
                      personalReady={commandPersonalReady}
                      onChange={updatePost}
                      target={firstPost ? { kind: 'thread', id: thread.id } : { kind: 'post', id: post.id }}
                      replyCount={
                        firstPost && pageCurrent && observationMatches && comments.state === 'current'
                          ? comments.count
                          : undefined
                      }
                      counts={firstPost ? (thread.reactions ?? {}) : 'reactions' in post ? (post.reactions ?? {}) : {}}
                      value={reactionKinds.find((kind) => kind === reactionValue) ?? null}
                      signedIn={commandSession === 'signed-in'}
                      sessionKnown={commandSession === 'signed-in' || commandSession === 'signed-out'}
                      returnTo={returnTo}
                      verification={verification}
                      onMutation={onMutation}
                      onPageRefresh={refreshPage}
                      onOpeningPostChange={(restored) => {
                        if (!isPageCallbackCurrent()) return;
                        const title = restored ? thread.title : null;
                        setReading((current) => ({
                          ...current,
                          page: { ...current.page, thread: { ...current.page.thread, title } },
                        }));
                        rememberThreadSlug(thread.id, title);
                        if (!isPageCallbackCurrent()) return;
                      }}
                      replyParents={replyParents}
                      replyParentReader={parentReader}
                      replyPending={replyPending || !replyAvailable}
                      onReply={() => selectReplyParent(post.id)}
                      acceptedAnswerAction={
                        answerOwner && reply && !alreadyAccepted ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto min-h-7 max-w-full whitespace-normal"
                            disabled={answerCommand.disabled}
                            onClick={() => void answerCommand.send(reply)}
                          >
                            {selected ? m.thread_answer_replace() : m.thread_answer_accept()}
                          </Button>
                        ) : null
                      }
                      acceptedAnswerFeedback={post.id === answerCommand.feedbackPost ? answerCommand.feedback : null}
                      subjects={provenanceSubjects}
                      currentVote={currentPersonal?.reviewVotes[post.id]}
                      review={firstPost && thread.kind === 'review'}
                      discussionTitle={
                        firstPost && thread.kind === 'discussion' && thread.visibility === 'published'
                          ? (thread.title ?? undefined)
                          : undefined
                      }
                    />
                  );
                }}
              />
            ) : (
              <p className="rounded-xl bg-card p-4 text-muted-foreground">
                {posts.next ? m.thread_reading_empty_page() : m.thread_posts_empty()}
              </p>
            )}
            {pageCurrent && posts.next ? (
              <nav aria-label={m.thread_posts_heading()}>
                <a
                  href={threadLocation(
                    getLocale(),
                    { id: thread.id, title: displayTitle },
                    posts.next,
                    undefined,
                    undefined,
                    boardReturn,
                    pollReturn,
                    subjectReturn,
                  )}
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'h-auto min-h-7 max-w-full whitespace-normal',
                  })}
                >
                  {m.threads_next_page()}
                </a>
              </nav>
            ) : null}
          </section>
          {composer.current ? (
            <section
              aria-label={m.thread_reply_label()}
              className="min-w-0"
              hidden={!currentPersonal || !pageCurrent}
              inert={!currentPersonal || !pageCurrent}
            >
              <ThreadReplyComposer
                key={`${thread.id}:${composer.current.viewerId}`}
                initialKey={composer.current.initialKey}
                canSubmit={pageCurrent && replyAvailable && currentPersonal !== undefined}
                slowModeAdvice={
                  page.composed
                    ? page.composed.currentness.slowMode === 'current' && observationMatches
                      ? page.composed.slowMode
                      : { state: 'unavailable', retryable: true }
                    : undefined
                }
                slowModeSource={slowModeSource}
                slowModeSelection={slowModeSelection}
                containerId={thread.id}
                boardId={thread.boardId}
                credentialMode={session === 'signed-in' ? 'session' : 'anonymous'}
                parentId={replyTarget.parentId}
                parents={replyParents}
                authors={authors}
                focusRequest={replyTarget.focusRequest}
                pending={replyPending}
                onPendingChange={setReplyPending}
                onCancel={() => selectReplyParent(null)}
                onSubmit={async ({ body, idempotencyKey, mediaIds, parentId }) => {
                  if (!isPageCallbackCurrent()) throw new Error('Thread reader changed');
                  const result = await replyToThread({
                    data: {
                      threadId: thread.id,
                      body,
                      idempotencyKey,
                      ...(parentId === undefined ? {} : { parentId }),
                      ...(mediaIds.length > 0 ? { mediaIds } : {}),
                    },
                    headers: csrfHeaders(),
                    fetch: draftFetch(body),
                  });
                  return result.ok ? { ok: true as const, value: result.post } : result;
                }}
                onSuccess={(post) => {
                  if (!isPageCallbackCurrent()) {
                    // A previous reply's refresh can replace the reader while this reply is in flight.
                    // Use a fresh read from the same visit instead of displaying a retired response body.
                    if (currentWriteVisit.current !== writeVisit) return;
                    setReplyTarget((current) => (current === replyTarget ? { ...current, parentId: null } : current));
                    setReplyFollowUp(writeVisit);
                    return;
                  }
                  setPosts((current) => ({
                    ...current,
                    posts: current.posts.some((item) => item.id === post.id)
                      ? current.posts.map((item) => (item.id === post.id ? post : item))
                      : [...current.posts, post],
                  }));
                  setReplyTarget((current) => ({ ...current, parentId: null }));
                  if (isPageCallbackCurrent()) void refreshPage().catch(() => {});
                }}
              />
            </section>
          ) : null}
          {currentPersonal ? null : session === 'signed-out' ? (
            <div className="rounded-xl bg-card p-4 sm:p-6">{signedOut}</div>
          ) : (
            <p role="status" className="px-1 text-sm text-muted-foreground">
              {session === 'unavailable' ? m.thread_reading_participation_unavailable() : m.thread_reading_preparing()}
            </p>
          )}
          {composer.current?.viewerId ? (
            <div hidden={!currentPersonal?.viewerId} inert={!currentPersonal?.viewerId}>
              <Collapsible data-slot="thread-actions" className="min-w-0">
                <CollapsibleTrigger
                  aria-controls={`thread-actions-${thread.id}`}
                  render={<Button variant="ghost" size="sm" />}
                >
                  {m.thread_content_more_actions()}
                </CollapsibleTrigger>
                {/* Closing secondary actions must retain the actor's confirmation and uncertain command intent. */}
                <CollapsibleContent id={`thread-actions-${thread.id}`} keepMounted className="pt-2">
                  <AuthorErasureEntry
                    key={`${thread.id}:${composer.current.viewerId}`}
                    threadId={thread.id}
                    viewerId={currentPersonal?.viewerId ?? composer.current.viewerId}
                    {...authorErasure}
                  />
                </CollapsibleContent>
              </Collapsible>
            </div>
          ) : null}
        </div>
        {summary && realm ? (
          <aside aria-labelledby="thread-community-heading" className="hidden rounded-xl bg-card p-5 lg:block">
            <h2 id="thread-community-heading" className="mb-3 text-sm font-semibold">
              {m.thread_reading_about()}
            </h2>
            <a
              href={`/${getLocale()}/realms/${encodeURIComponent(realm.id)}`}
              className="font-semibold underline-offset-4 hover:underline"
            >
              {realm.title}
            </a>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{summary}</p>
          </aside>
        ) : null}
      </div>
    </article>
  );
}
