import { usePublicationSlowMode } from '../community/realm-community/publication-controls';
import { SlowModePortProvider } from './slow-mode';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentItemHeading } from '@rezics/ui/content-item';
import type { MenuEntry } from '@rezics/ui/menu';
import { reactionKinds } from '@rezics/ui/reactions';
import { cn } from '@rezics/ui/utils';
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
  type ReactNode,
} from 'react';
import { AccountActionDialog } from '../session/account-action-dialog';
import { useDiscussionVisit } from '../community/realm-discussion-return';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { Trash2Icon } from 'lucide-react';
import type { ThreadReadingPost } from './thread-page-view';
import { useContinuousReplies } from './continuous-replies';
import { ThreadTailEntry } from './thread-tail-entry';
import { usePresence } from '../presence';
import { ThreadViewers, WritingPresence } from '../presence/indicators';
import { admittedPollDirectoryReturn, pollDirectoryAnchor } from '../community/realm-community/polls-address';
import { currentPollDirectoryViewer, usePollDirectoryAdmission } from '../community/realm-community/polls-admission';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { PageAuthors } from '../identity/read';
import type { SessionState } from '../session/state';
import { readReplyParent } from './reads';
import { parseHistoryReturnIntent } from './revision-return/history-return';
import { beginPostArrival } from './post-arrival';
import { CopyDiscussionLink } from './copy-discussion-link';
import {
  rememberThreadSlug,
  threadCommentsHref,
  threadLocation,
  threadPostsHeadingId,
  threadSearch,
} from './thread-href';
import type { ThreadSubject } from './subjects';
import type { LoadedThreadPage, ThreadPost } from './thread-page';
import type { readThreadPersonal } from './reads';
import { ReplyParentReader } from './reply-context';
import { ConversationBranches, conversationPostElement } from './conversation-branches';
import { conversationPageModel } from './conversation-page-model';
import { threadPageViewerMatches } from './thread-page-advice';
import { replyToThread } from './actions';
import { csrfHeaders } from '../session/browser-state';
import { draftFetch } from './composer';
import { videoArrivalTarget } from './video-arrival';
import { boardArrivalTarget } from './subject-boards/board-arrival';
import { ComparisonScope } from './subject-boards/compare';
import { PreviewScope } from './subject-boards/preview-scope';
import type { ReplyQuoteReceiver } from './reply-quote-blocks';
import { ReplyEntry } from './reply-entry';
import { ThreadReplyComposer } from './reply-context-composer';
import { useReplyLock } from './reply-lock';
import { AuthorErasureEntry, type OpenAuthorErasure } from './author-erasure-entry';
import { authorErasureSessionIsReady, authorErasureSessionSource } from './author-erasure-lifetime';
import { UnavailableOpeningActions, useThreadActivity } from './thread-activity/view';
import type { SlowModeVisitOwner } from './slow-mode/contract';
import { mentionsForThreadPost } from './thread-page-context';
import { subjectPublicationReturn } from '../features/pages/subject-community-navigation';
import { ReplyCorrection } from './reply-correction';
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
export type ThreadPageRefreshReason = 'discussion-title' | 'review-opening';

function PollDirectoryReturn({ href, current }: { href: string; current: () => boolean }) {
  const admission = usePollDirectoryAdmission();
  const client = useContext(QueryClientContext);
  const viewer = admission === 'available' ? currentPollDirectoryViewer(client) : undefined;
  if (!viewer) return null;
  return (
    <a
      data-slot="realm-polls-return"
      href={href}
      className="ui-touch-target inline-flex min-h-8 items-center rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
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
  arrival?: ReturnType<typeof beginPostArrival>,
  board?: string,
  video?: string,
) {
  if (!pageCurrent || isPageCallbackCurrent?.() === false) return arrival?.release();
  const fragment = hash.replace(/^#/, '');
  if (!fragment.startsWith('post-')) return arrival?.release();
  const id = fragment.slice('post-'.length);
  const matches = posts.filter((post) => post.id === id);
  const [post] = matches;
  if (matches.length !== 1 || !post || post.threadId !== threadId || post.availability !== 'available')
    return arrival?.release();
  if (
    !list ||
    list.id !== `thread-${threadId}` ||
    list.hasAttribute('inert') ||
    list.getAttribute('aria-hidden') === 'true'
  )
    return arrival?.release();
  const HTMLElementConstructor = list.ownerDocument.defaultView?.HTMLElement;
  const target = conversationPostElement(list, fragment);
  if (!HTMLElementConstructor || !(target instanceof HTMLElementConstructor)) return arrival?.release();
  const destination = (board ? boardArrivalTarget(target) : videoArrivalTarget(target, post, video)) ?? target;
  if (arrival)
    return arrival.place(target, () => list.contains(target) && isPageCallbackCurrent?.() !== false, destination);
  destination.scrollIntoView({ block: 'start' });
  destination.focus({ preventScroll: true });
}

/** Remove obsolete page disclosure while keeping each keyed post component mounted for local drafts. */
function redactThreadReadingPage(page: ThreadReadingPage): ThreadReadingPage {
  const empty = fromPlainText('', 'blocks');
  const threadRecord = page.thread as typeof page.thread & { authorId?: string };
  const {
    authorId: _threadAuthor,
    publishedByDelegate: _threadDelegate,
    firstPost,
    interactivePilot: _interactivePilot,
    subjectIds: _subjectIds,
    ...threadFields
  } = threadRecord;
  const {
    authorId: _openingAuthor,
    publishedByDelegate: _openingDelegate,
    revisedAt: _openingRevisedAt,
    revisionId: _openingRevisionId,
    sha256: _openingSha256,
    mediaIds: _openingMediaIds,
    presentation: _openingPresentation,
    subjectIds: _openingSubjectIds,
    subjectId: _openingSubjectId,
    body: _openingBody,
    ...openingFields
  } = firstPost as typeof firstPost & {
    authorId?: string;
    publishedByDelegate?: true;
    revisedAt?: string;
    revisionId?: string;
    sha256?: string | null;
    mediaIds?: string[];
    presentation?: unknown;
    subjectIds?: string[];
    subjectId?: string;
    body?: unknown;
  };
  void [
    _threadAuthor,
    _threadDelegate,
    _interactivePilot,
    _openingDelegate,
    _subjectIds,
    _openingAuthor,
    _openingRevisedAt,
    _openingRevisionId,
    _openingSha256,
    _openingMediaIds,
    _openingPresentation,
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
      presentation?: unknown;
      body?: unknown;
    };
    const {
      authorId: _postAuthor,
      publishedByDelegate: _postDelegate,
      revisedAt: _revisedAt,
      revisionId: _revisionId,
      body: _body,
      mediaIds: _mediaIds,
      presentation: _presentation,
      ...safePost
    } = value;
    void [_postAuthor, _postDelegate, _revisedAt, _revisionId, _body, _mediaIds, _presentation];
    return { ...safePost, body: empty, mediaIds: [], sha256: null } as unknown as typeof post;
  });
  const {
    realm: _realm,
    publicationPlace: _publicationPlace,
    dedicatedFeed: _dedicatedFeed,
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
    _realm,
    _publicationPlace,
    _dedicatedFeed,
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
  comment,
  pageCurrent = true,
  pageCallbackRevision = '0:0',
  isPageCallbackCurrent = () => true,
  readAuthority,
  historyReadAuthority,
  preserveHistoryOnConnect = false,
  activityQueryKey,
  personal,
  replyReadPending = false,
  session,
  readerSubject,
  returnTo,
  renderHeader,
  renderReaderTools,
  onMutation,
  onPageRefresh,
  onPostIdsChange,
  onNavigate,
  Post,
  authorErasure,
}: {
  page: ThreadReadingPage;
  /** The opening is a peer comment. The work owns ordering and the idle composer. */
  comment?: { reply: boolean; title: string };
  pageCurrent?: boolean;
  pageCallbackRevision?: string;
  isPageCallbackCurrent?: () => boolean;
  readAuthority?: object;
  historyReadAuthority?: object;
  preserveHistoryOnConnect?: boolean;
  activityQueryKey?: QueryKey;
  Post: typeof ThreadReadingPost;
  personal: ThreadReadingPersonal | undefined;
  replyReadPending?: boolean;
  session: SessionState | 'unknown';
  readerSubject?: string | null | undefined;
  returnTo: string;
  renderReaderTools?: (title: string | null, page: ThreadReadingPage) => ReactNode;
  renderHeader: (title: string | null, page: ThreadReadingPage) => ReactNode;
  onMutation: () => Promise<void>;
  onPageRefresh: (reason?: ThreadPageRefreshReason) => Promise<ThreadReadingPage | undefined>;
  onPostIdsChange?: (ids: string[]) => void;
  onNavigate?: (href: string) => void;
  authorErasure?: Omit<ComponentProps<typeof AuthorErasureEntry>, 'threadId' | 'viewerId' | 'openRef'>;
}) {
  const phone = useIsMobile();
  const location = useLocation();
  const visitRealm = useDiscussionVisit('realm');
  const router = useRouter();
  const {
    cursor,
    sort,
    post: linkedPost,
    board,
    video,
    placeReturn,
    pollReturn,
    subjectReturn,
  } = threadSearch(comment ? {} : location.search);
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
  const { thread, realm, verification, now } = page;
  const continuation = page.composed ? page.composed.query.cursor : cursor;
  const postList = useRef<HTMLOListElement>(null);
  const postsRegion = useRef<HTMLDivElement>(null);
  function readingHref(position?: string, post?: string, order: 'oldest' | 'new' = sort ?? 'oldest') {
    return threadLocation(
      getLocale(),
      thread,
      position,
      post,
      undefined,
      placeReturn,
      pollReturn,
      subjectReturn,
      order === 'new' ? 'new' : undefined,
    );
  }
  const stream = useContinuousReplies({
    list: postList,
    sort,
    page,
    source: sourcePage,
    revision: pageCallbackRevision,
    enabled:
      pageCurrent &&
      (session === 'signed-out' || session === 'signed-in') &&
      !!page.composed &&
      threadPageViewerMatches(page.composed, session === 'signed-in' ? (readerSubject ?? page.viewerId) : null),
    isCurrent: isPageCallbackCurrent,
    restart: readingHref(),
    onChanged: () => refreshPage(),
  });
  const { posts, authors } = stream;
  const exactPost =
    linkedPost &&
    location.hash.replace(/^#/, '') === `post-${linkedPost}` &&
    !parseHistoryReturnIntent(location.searchStr)
      ? linkedPost
      : undefined;
  const arrival = useRef<ReturnType<typeof beginPostArrival> | undefined>(undefined);
  useLayoutEffect(() => {
    if (!exactPost) return;
    const visit = beginPostArrival(window, exactPost, router.history);
    arrival.current = visit;
    return () => {
      visit.release();
      arrival.current = undefined;
    };
  }, [exactPost, location.href, location.state.__TSR_key, router]);
  const permalinkPage = useRef({ posts: posts.posts, threadId: thread.id, pageCurrent, isPageCallbackCurrent });
  permalinkPage.current = { posts: posts.posts, threadId: thread.id, pageCurrent, isPageCallbackCurrent };
  const focusedLocation = useRef<string | undefined>(undefined);
  useEffect(() => {
    const current = permalinkPage.current;
    const visit = JSON.stringify([location.state.__TSR_key, location.href]);
    if (focusedLocation.current === visit || !current.pageCurrent || !current.isPageCallbackCurrent()) return;
    // The public document can be replaced when the personal read admits the chosen board action.
    // Keep the same cancellable arrival until that read settles, including a refusal.
    if ((board || video) && exactPost && (session === 'unknown' || replyReadPending)) return;
    focusedLocation.current = visit;
    if (location.hash.replace(/^#/, '') === threadPostsHeadingId) {
      postsRegion.current?.focus({ preventScroll: true });
      postsRegion.current?.scrollIntoView?.({ block: 'start' });
      return;
    }
    // The history reader owns focus until restoration completes or the reader moves elsewhere.
    const history = parseHistoryReturnIntent(location.searchStr);
    if (history && location.hash.replace(/^#/, '') === `post-${history.postId}`) return;
    if (exactPost && page.linkedPostUnavailable) return arrival.current?.release();
    const list = postList.current;
    focusThreadPostLocation(
      location.hash,
      current.threadId,
      current.posts,
      list,
      current.pageCurrent,
      () =>
        current.isPageCallbackCurrent() &&
        permalinkPage.current.pageCurrent &&
        permalinkPage.current.threadId === current.threadId &&
        permalinkPage.current.posts === current.posts &&
        postList.current === list,
      arrival.current,
      exactPost ? board : undefined,
      exactPost ? video : undefined,
    );
  }, [
    location,
    pageCurrent,
    pageCallbackRevision,
    exactPost,
    page.linkedPostUnavailable,
    board,
    video,
    session,
    replyReadPending,
  ]);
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
  const [replyState, setReplyState] = useState<'idle' | 'writing' | 'paused'>('idle');
  const replyExpanded = replyState === 'writing';
  const replyPanel = useRef<HTMLElement>(null);
  const replyEntry = useRef<HTMLButtonElement>(null);
  const returnToReply = useRef(false);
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
  const [sendingReply, setReplyPending] = useState(false);
  const [replyRefresh, setReplyRefresh] = useState<object>();
  const replyPending = sendingReply || replyRefresh !== undefined;
  const branches = useMemo(
    () => conversationPageModel(thread.id, posts.posts, stream.boundaries),
    [thread.id, posts.posts, stream.boundaries],
  );
  const replyParents = useMemo(
    () => new Map([...branches.byId].map(([id, row]) => [id, posts.posts[row.index]!])),
    [branches, posts.posts],
  );
  // Private composed advice is consumed only while the session still says signed in.
  const currentPersonal = pageCurrent && session === 'signed-in' ? personal : undefined;
  const signedInViewer =
    session === 'signed-in' ? (currentPersonal?.viewerId ?? page.viewerId ?? readerSubject ?? undefined) : undefined;
  const observationMatches = !page.composed || threadPageViewerMatches(page.composed, signedInViewer ?? null);
  // A public page can stay readable while the signed-in reader gets a cursor of their own.
  const cursorPending = session === 'signed-in' && page.composed?.viewer.kind === 'anonymous';
  const replyAdvised =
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
  const branchScope = useMemo(
    () => ({}),
    [readAuthority, stream.oldest, sessionRevision, pageCurrent, pageCallbackRevision],
  );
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
  const composer = useRef<{ viewerId: string | null; initialKey: string; started: boolean } | null>(null);
  if (currentPersonal && (!composer.current || composer.current.viewerId !== currentPersonal.viewerId)) {
    composer.current = {
      viewerId: currentPersonal.viewerId,
      initialKey: currentPersonal.idempotencyKey,
      started: false,
    };
  }
  const summary = !comment && realm?.summary?.trim();
  useEffect(() => {
    if (isPageCallbackCurrent()) onPostIdsChange?.(posts.posts.map((post) => post.id));
  }, [posts.posts, onPostIdsChange, pageCallbackRevision]);

  function selectReplyParent(parentId: string | null) {
    if (replyPending) return;
    const next = { parentId, focusRequest: replyTargetRef.current.focusRequest + 1 };
    replyTargetRef.current = next;
    setReplyTarget(next);
    setReplyState('writing');
  }
  useLayoutEffect(() => {
    if (!returnToReply.current || replyExpanded) return;
    if (phone && !comment) {
      if (!replyEntry.current) return;
      returnToReply.current = false;
      replyEntry.current.focus({ preventScroll: true });
      return;
    }
    returnToReply.current = false;
    const row = replyTarget.parentId && conversationPostElement(postList.current, `post-${replyTarget.parentId}`);
    const action = row && !row.closest('[hidden]') && row.querySelector<HTMLElement>('[data-slot="feed-reply-action"]');
    (action || replyEntry.current)?.focus();
  });
  function updatePost(post: ThreadPost) {
    if (!isPageCallbackCurrent()) return;
    if (stream.update(post)) return;
    setPosts((current) => ({ ...current, posts: current.posts.map((item) => (item.id === post.id ? post : item)) }));
  }
  async function refreshReading(reason?: ThreadPageRefreshReason) {
    if (!isPageCallbackCurrent()) throw new Error('Thread reader changed');
    const scope = currentRefresh.current;
    const updated = await onPageRefresh(reason);
    if (!mounted.current) throw new Error('Thread reader changed');
    if (!updated) throw new Error('Current thread page unavailable');
    const current = currentRefresh.current === scope && isPageCallbackCurrent();
    if (current) setReading({ source: sourcePage, page: updated, redacted: false });
    return { updated, current };
  }
  async function refreshPage(reason?: ThreadPageRefreshReason) {
    const { updated, current } = await refreshReading(reason);
    if (!current) throw new Error('Thread reader changed');
    return updated;
  }

  const selection = page.acceptedAnswerSelection;
  // An accepted revision may be off-page or superseded. Only its exact current row can be marked or jumped to.
  const answer = pageCurrent ? page.acceptedAnswer : undefined;
  const opening = answer && thread.question && observationMatches ? replyParents.get(thread.firstPost.id) : undefined;
  const answerRow = answer ? branches.byId.get(answer.postId) : undefined;
  const answerPost = answerRow?.readable ? posts.posts[answerRow.index] : undefined;
  const acceptedPostId =
    answer && answerPost?.availability === 'available' && answerPost.revisionId === answer.revisionId
      ? answerPost.id
      : undefined;
  const answerViewer =
    pageCurrent && observationMatches && signedInViewer === page.viewerId ? signedInViewer : undefined;
  const answerSession = observation.read();
  const answerCsrf = authorErasureSessionIsReady(answerSession, answerViewer) ? answerSession.csrfToken : undefined;
  const writeVisit = useMemo(
    () => ({}),
    [thread.id, location.pathname, location.searchStr, readAuthority, observation, sessionRevision],
  );
  const currentWriteVisit = useRef(writeVisit);
  currentWriteVisit.current = writeVisit;
  const readableDiscussion =
    pageCurrent &&
    observationMatches &&
    thread.kind === 'discussion' &&
    thread.visibility === 'published' &&
    thread.firstPost.availability === 'available' &&
    (!replyParents.has(thread.firstPost.id) || replyParents.get(thread.firstPost.id)?.availability === 'available');
  const originSubject =
    readableDiscussion && thread.subjectIds?.length
      ? subjectPublicationReturn(subjectReturn, thread.subjectIds, getLocale(), thread.id)?.split('/')[3]
      : undefined;
  const signedOutReader = session === 'signed-out' && answerSession?.state === 'signed-out';
  const pageDenied =
    page.composed?.currentness.actions === 'current' &&
    page.composed.actions.state === 'current' &&
    page.composed.actions.reply.state === 'denied';
  const lockOwner = useMemo(() => {
    if (!readableDiscussion) return;
    if (answerViewer && answerCsrf)
      return { threadId: thread.id, viewerId: answerViewer, csrfToken: answerCsrf, pageDenied };
    if (signedOutReader) return { threadId: thread.id, viewerId: null, pageDenied };
    return;
  }, [
    readableDiscussion,
    thread.id,
    answerViewer,
    answerCsrf,
    signedOutReader,
    pageDenied,
    writeVisit,
    pageCallbackRevision,
  ]);
  const replyLock = useReplyLock(
    lockOwner,
    writeVisit,
    () => isPageCallbackCurrent() && observation.snapshot() === sessionRevision,
    () => refreshPage(),
  );
  const replyAvailable = replyAdvised && !replyLock.blocked;
  // An unavailable lock lookup cannot turn an explicit page refusal into a sign-in invitation.
  const guestReplyBlocked =
    replyLock.blocked ||
    (session === 'signed-out' &&
      pageCurrent &&
      page.composed?.viewer.kind === 'anonymous' &&
      page.composed.currentness.actions === 'current' &&
      page.composed.actions.state === 'current' &&
      (page.composed.actions.reply.state === 'denied' || page.composed.actions.reply.state === 'withheld'));
  const replyReaderReady =
    pageCurrent &&
    observationMatches &&
    !!currentPersonal?.viewerId &&
    (readerSubject == null || readerSubject === currentPersonal.viewerId) &&
    (page.viewerId === undefined || page.viewerId === currentPersonal.viewerId) &&
    (!client || authorErasureSessionIsReady(answerSession, currentPersonal.viewerId));
  const canSubmitReply = replyReaderReady && (replyAdvised || replyLock.blocked);
  // An uncertain request keeps its sender, destination and payload. A refresh can replace
  // the page ticket within that same visit, so only its admission and refusal listener move.
  const writer = composer.current;
  const replyOwner = useMemo(
    () => ({}),
    [writeVisit, writer, readerSubject, thread.kind, thread.boardId, thread.placeId, thread.firstPost.id],
  );
  const replyAccess = {
    owner: replyOwner,
    canSubmit: canSubmitReply,
    current: () => replyReaderReady && observation.snapshot() === sessionRevision && isPageCallbackCurrent(),
    refused: replyLock.refused,
  };
  const liveReply = useRef<typeof replyAccess | null>(null);
  useLayoutEffect(() => {
    liveReply.current = replyAccess;
    return () => {
      liveReply.current = null;
    };
  });
  function currentReplyAccess() {
    const latest = liveReply.current;
    if (!latest || currentWriteVisit.current !== writeVisit || latest.owner !== replyOwner || !latest.current()) return;
    return latest;
  }
  const [replyFollowUp, setReplyFollowUp] = useState<object>();
  const [receipt, setReceipt] = useState<{ visit: object; viewer: string; postId: string }>();
  const createdId =
    pageCurrent &&
    observationMatches &&
    session === 'signed-in' &&
    receipt?.visit === writeVisit &&
    receipt.viewer === readerSubject &&
    receipt.viewer === signedInViewer &&
    answerSession?.state === 'signed-in' &&
    receipt.viewer === answerSession.subject &&
    (page.viewerId === undefined || receipt.viewer === page.viewerId)
      ? receipt.postId
      : undefined;
  const createdRow = createdId ? replyParents.get(createdId) : undefined;
  const liveThread =
    pageCurrent && observationMatches && signedInViewer && thread.firstPost.availability === 'available'
      ? thread.id
      : null;
  const latestPostId = usePresence(liveThread ? { kind: 'thread.viewing', threadId: liveThread } : null)?.latestPostId;
  const complete = !continuation && !page.posts.next && !sort;
  const atNewest = complete || (sort === 'new' && !continuation && !linkedPost);
  const missingLatest = atNewest && latestPostId && latestPostId !== createdId && !replyParents.has(latestPostId);
  const showBesideEditor = replyExpanded && (phone || !!replyTarget.parentId);
  const liveDiscussion = liveThread && (
    <WritingPresence topic={{ kind: 'thread.replying', threadId: liveThread }} announce={replyExpanded} />
  );
  // View retains the reader's way back, including when opened in a separate tab.
  // Copy only shares the public locator, never a list cursor or other visit coordinates.
  const sentReply =
    createdId && (!createdRow || createdRow.availability === 'available')
      ? {
          view: readingHref(undefined, createdId),
          share: threadLocation(getLocale(), { id: thread.id, title: displayTitle }, undefined, createdId),
        }
      : undefined;
  // A locally appended row can precede replacement of the page and its personal controls.
  // Keep the next keyboard or touch selection out of that handoff without clearing the draft.
  function refreshAfterReply() {
    const pending = {};
    setReplyRefresh(pending);
    void refreshPage()
      .catch(() => {})
      .finally(() => {
        if (mounted.current) setReplyRefresh((current) => (current === pending ? undefined : current));
      });
  }
  // A reply can finish before the same visit's replacement caller connects.
  useEffect(() => {
    if (replyFollowUp === undefined) return;
    if (replyFollowUp !== replyOwner) {
      setReplyFollowUp(undefined);
      return;
    }
    if (!pageCurrent || !isPageCallbackCurrent()) return;
    setReplyFollowUp(undefined);
    refreshAfterReply();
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
    writeVisit,
    () => isPageCallbackCurrent() && observation.snapshot() === sessionRevision,
    async () => {
      const { updated, current } = await refreshReading();
      // The route installs its new caller before the old callback resumes. Only the selection
      // witness may cross this handoff. The new page must independently display that selection.
      if (
        !current &&
        (currentWriteVisit.current !== writeVisit ||
          observation.snapshot() !== sessionRevision ||
          updated.thread.id !== thread.id ||
          !answerViewer ||
          updated.viewerId !== answerViewer)
      )
        throw new Error('Thread reader changed');
      return updated.acceptedAnswerSelection;
    },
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
        className="ui-control-sm"
        disabled={answerCommand.disabled}
        onClick={(event) => void answerCommand.send(null, event.detail === 0 ? event.currentTarget : undefined)}
      >
        {m.thread_answer_clear()}
      </Button>
    ) : null;
  const quoteReplyRef = useRef<ReplyQuoteReceiver | null>(null);
  const canFocusReply = replyReaderReady && replyAvailable && !replyPending;
  // A settled public fallback is not a pending private read. Never infer membership or a lock
  // from missing reply advice. A retained editor still owns its draft and any unresolved send.
  if (composer.current && replyReaderReady && replyAvailable) composer.current.started = true;
  const replyProblem =
    pageCurrent &&
    session === 'signed-in' &&
    !replyReadPending &&
    !replyPending &&
    !replyLock.blocked &&
    !replyLock.recheckingDenial &&
    (!replyReaderReady || !replyAdvised)
      ? observationMatches && pageDenied
        ? 'denied'
        : 'unavailable'
      : undefined;
  const requestedReply = useRef(false);
  useEffect(() => {
    if (!comment?.reply || requestedReply.current || !canFocusReply || !isPageCallbackCurrent()) return;
    requestedReply.current = true;
    selectReplyParent(thread.firstPost.id);
  }, [comment?.reply, canFocusReply, pageCallbackRevision, thread.firstPost.id]);
  const focusedReplyLocation = useRef<typeof location | undefined>(undefined);
  useEffect(() => {
    if (comment || location.hash.replace(/^#/, '') !== 'reply') {
      focusedReplyLocation.current = undefined;
      return;
    }
    if (!canFocusReply || !isPageCallbackCurrent() || focusedReplyLocation.current === location) return;
    focusedReplyLocation.current = location;
    // A sign-in return can ask to reply to the exact public post. The fresh page must
    // contain that post. Never redirect a missing target to an untargeted reply.
    if (linkedPost && (page.linkedPostUnavailable || replyParents.get(linkedPost)?.availability !== 'available'))
      return;
    selectReplyParent(replyTargetRef.current.parentId ?? linkedPost ?? null);
  }, [location, canFocusReply, pageCallbackRevision, linkedPost, page.linkedPostUnavailable, replyParents]);

  const publicationSlowMode = usePublicationSlowMode(currentPersonal?.viewerId ?? '', thread.kind);
  const directoryReturn = pageCurrent
    ? admittedPollDirectoryReturn(pollReturn, { locale: getLocale(), realmId: page.realm?.id ?? null })
    : undefined;

  const guestReply = pageCurrent && session === 'signed-out' && !guestReplyBlocked;
  function replyDestination(post?: string) {
    if (comment) return returnTo;
    const href = readingHref(post ? undefined : (continuation ?? undefined), post);
    return `${href.split('#', 1)[0]}#reply`;
  }
  const hasReplyRows = posts.posts.some((post) => post.id !== thread.firstPost.id);
  const openingOnly = posts.posts.length === 1 && !hasReplyRows;
  const resume = replyState === 'paused' || replyTarget.parentId !== null;
  const write = (
    <ReplyEntry
      ref={replyEntry}
      aria-controls={guestReply ? undefined : 'reply'}
      aria-expanded={guestReply || replyExpanded ? undefined : false}
      onClick={
        guestReply
          ? undefined
          : () => {
              if (currentReplyAccess() && (canFocusReply || resume)) selectReplyParent(replyTargetRef.current.parentId);
            }
      }
    >
      {!guestReply && replyExpanded
        ? m.conversation_jump_reply()
        : !guestReply && resume
          ? m.conversation_resume_reply()
          : m.thread_reply_placeholder()}
    </ReplyEntry>
  );
  const replyTrigger = guestReply ? (
    <AccountActionDialog
      action={{ label: m.thread_reply_placeholder(), target: displayTitle ?? m.threads_untitled() }}
      returnTo={replyDestination()}
      trigger={write}
    />
  ) : canFocusReply || (replyReaderReady && resume && !replyPending) ? (
    write
  ) : null;

  const activity = useThreadActivity({
    revision: pageCallbackRevision,
    activity: page.conversationActivity,
    replyAccess: replyProblem,
    locked: replyLock.locked,
    interrupted: cursorPending && authorErasureSessionIsReady(answerSession, signedInViewer) ? writeVisit : undefined,
    publication: page,
    queryKey: activityQueryKey,
    current: pageCurrent && observationMatches,
    isCurrent: isPageCallbackCurrent,
    onRetry: refreshPage,
  });
  // Use the same live count as the opening action. A retired or partial read cannot confirm an empty discussion.
  const count = activity().replyCount;
  const noPublicReplies = openingOnly && !continuation && !posts.next && count?.kind === 'exact' && count.value === 0;
  const openErasure = useRef<OpenAuthorErasure>(null);
  const openingMenu = useRef<HTMLButtonElement>(null);
  const erasureEntry: MenuEntry | undefined = currentPersonal?.viewerId
    ? {
        type: 'destructive',
        label: m.author_erasure_action(),
        disabled: !authorErasureSessionIsReady(answerSession, currentPersonal.viewerId),
        icon: <Trash2Icon />,
        onSelect: () => {
          if (isPageCallbackCurrent() && observation.snapshot() === sessionRevision) openErasure.current?.(openingMenu);
        },
      }
    : undefined;
  const openingActions = (firstAnchor?: string) => ({
    ...activity(firstAnchor),
    erasureEntry,
    menuButton: openingMenu,
  });
  const commentHeader = (firstAnchor?: string) => (
    <div
      ref={postsRegion}
      tabIndex={-1}
      className="flex min-w-0 basis-full scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ContentItemHeading level={2} id={threadPostsHeadingId} className="sr-only">
        {m.thread_posts_heading()}
      </ContentItemHeading>
      {replyLock.recovery ? (
        <div className="basis-full rounded-lg bg-muted/60 px-3 py-1 text-muted-foreground">{replyLock.recovery}</div>
      ) : null}
      {!branches.byId.has(thread.firstPost.id) ? (
        <UnavailableOpeningActions actions={openingActions(firstAnchor)} signedIn={session === 'signed-in'} />
      ) : null}
    </div>
  );

  const replyReceipt = sentReply ? (
    <div role="status" data-slot="thread-reply-receipt" className="flex flex-wrap items-center gap-2 text-sm">
      <a
        href={sentReply.view}
        className="inline-flex ui-control items-center text-primary underline underline-offset-4"
        onClick={(event) => {
          if (!isPageCallbackCurrent() || observation.snapshot() !== sessionRevision) {
            event.preventDefault();
            return;
          }
          if (
            !onNavigate ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey
          )
            return;
          event.preventDefault();
          onNavigate(sentReply.view);
        }}
      >
        {m.thread_reply_view_sent()}
      </a>
      <CopyDiscussionLink href={sentReply.share} copyOnly />
    </div>
  ) : null;
  const replyEditor = composer.current?.started ? (
    <section
      id="reply"
      ref={replyPanel}
      aria-busy={replyRefresh !== undefined}
      aria-label={m.thread_reply_label()}
      className={cn(
        'col-start-1 row-start-1 grid min-w-0 self-start scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)]',
        'motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 motion-safe:ease-out motion-reduce:transition-none',
        replyExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0',
      )}
      hidden={!currentPersonal || !pageCurrent}
      inert={!currentPersonal || !pageCurrent || !replyExpanded}
      aria-hidden={!replyExpanded}
    >
      <div className="min-h-0 min-w-0 overflow-y-clip">
        <div className="py-2">
          {showBesideEditor && liveDiscussion}
          {replyLock.locked ? <p className="mb-2 text-sm font-medium">{m.gaplock_locked()}</p> : null}
          <SlowModePortProvider port={publicationSlowMode}>
            <ThreadReplyComposer
              interactivePilot={pageCurrent && thread.interactivePilot === true}
              threadTitle={comment?.title ?? displayTitle}
              key={`${thread.id}:${composer.current.viewerId}`}
              initialKey={composer.current.initialKey}
              quoteReplyRef={quoteReplyRef}
              canStart={replyAvailable}
              publishingSupported={
                readableDiscussion &&
                !thread.interactivePilot &&
                !thread.question &&
                !page.hasPoll &&
                (page.publicationPlace?.kind === 'global' || page.realm?.visibility === 'public')
              }
              canSubmit={canSubmitReply}
              suspendedReply={!currentPersonal || !pageCurrent}
              accountPreferencesActive={replyExpanded && replyReaderReady}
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
              boardId={thread.placeId}
              credentialMode={session === 'signed-in' ? 'session' : 'anonymous'}
              docked={phone}
              parentId={replyTarget.parentId}
              parents={replyParents}
              authors={authors}
              focusRequest={replyExpanded ? replyTarget.focusRequest : 0}
              pending={replyPending}
              onPendingChange={setReplyPending}
              onReplyToThread={() => selectReplyParent(null)}
              onCollapse={(hasDraft) => {
                returnToReply.current = true;
                setReplyState(hasDraft || replyTarget.parentId ? 'paused' : 'idle');
              }}
              onSubmit={async ({ body, idempotencyKey, mediaIds, parentId, publishingAs, presentation, licence }) => {
                if (!currentReplyAccess()?.canSubmit) throw new Error('Thread reader changed');
                const result = await replyToThread({
                  data: {
                    threadId: thread.id,
                    body,
                    idempotencyKey,
                    ...(parentId === undefined ? {} : { parentId }),
                    ...(presentation ? { presentation, ...(licence ? { licence } : {}) } : {}),
                    ...(publishingAs ? { publishingAs } : {}),
                    ...(mediaIds.length > 0 ? { mediaIds } : {}),
                  },
                  headers: csrfHeaders(),
                  fetch: draftFetch(body),
                });
                if (
                  result.ok &&
                  publishingAs &&
                  (result.post.availability !== 'available' ||
                    result.post.authorId !== publishingAs.accountId ||
                    !result.post.publishedByDelegate ||
                    result.post.threadId !== thread.id ||
                    result.post.parentId !== (parentId ?? null))
                )
                  return { ok: false as const, reason: 'unavailable' as const };
                if (!result.ok && result.reason === 'thread-locked') currentReplyAccess()?.refused();
                return result.ok ? { ok: true as const, value: result.post } : result;
              }}
              onSuccess={(post) => {
                if (
                  currentWriteVisit.current !== writeVisit ||
                  liveReply.current?.owner !== replyOwner ||
                  observation.snapshot() !== sessionRevision ||
                  post.threadId !== thread.id
                )
                  return;
                if (
                  currentPersonal?.viewerId &&
                  post.availability === 'available' &&
                  (post.authorId === currentPersonal.viewerId || post.publishedByDelegate === true)
                )
                  setReceipt({ visit: writeVisit, viewer: currentPersonal.viewerId, postId: post.id });
                // A completed embedded reply releases its target before the reader switches branches.
                if (comment && writer && composer.current === writer) writer.initialKey = crypto.randomUUID();
                if (comment || replyPanel.current?.closest('[data-reply-dock]')) {
                  returnToReply.current = true;
                  setReplyState('idle');
                }
                setReplyTarget((current) => (current === replyTarget ? { ...current, parentId: null } : current));
                if (!isPageCallbackCurrent() || !currentReplyAccess()) {
                  // A previous reply's refresh can replace the reader while this reply is in flight.
                  // Use a fresh read from the same visit instead of displaying a retired response body.
                  setReplyFollowUp(replyOwner);
                  return;
                }
                // Only a final, unfilled window can plausibly contain the newly appended reply.
                setPosts((current) => {
                  if (current.posts.some((item) => item.id === post.id)) return current;
                  if (sort || current.next || (page.composed && current.posts.length > page.composed.query.limit))
                    return current;
                  return { ...current, posts: [...current.posts, post] };
                });
                if (isPageCallbackCurrent()) refreshAfterReply();
              }}
            />
          </SlowModePortProvider>
        </div>
      </div>
    </section>
  ) : null;

  const article = (
    <article data-slot="thread-reading" className="mx-auto w-full min-w-0 text-foreground [overflow-wrap:anywhere]">
      <div
        className={
          comment
            ? 'w-full min-w-0'
            : summary
              ? 'mx-auto grid w-full min-w-0 max-w-[64.5rem] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]'
              : 'mx-auto w-full max-w-3xl'
        }
      >
        <div
          data-slot="thread-reading-column"
          className={cn('group/reading mx-auto w-full min-w-0', !comment && 'max-w-3xl space-y-3')}
        >
          {renderHeader(displayTitle, page)}
          {/* Retain confirmation and uncertain intent through menu closures and personal read gaps. */}
          {composer.current?.viewerId ? (
            <div className="empty:hidden" hidden={!currentPersonal?.viewerId} inert={!currentPersonal?.viewerId}>
              <AuthorErasureEntry
                key={`${thread.id}:${composer.current.viewerId}`}
                openRef={openErasure}
                threadId={thread.id}
                viewerId={composer.current.viewerId}
                {...authorErasure}
              />
            </div>
          ) : null}
          {replyLock.panel}
          {pollReader ? (
            <CommunityPoll
              key={JSON.stringify([thread.id, pageCallbackRevision, sessionRevision, pollReader.viewerId])}
              owner={pollReader}
              focusOnOpen={!!directoryReturn && location.hash.replace(/^#/u, '') === pollDirectoryAnchor}
              isCurrent={() => isPageCallbackCurrent() && observation.snapshot() === sessionRevision}
            />
          ) : null}
          {directoryReturn ? <PollDirectoryReturn href={directoryReturn} current={isPageCallbackCurrent} /> : null}
          <p
            role="status"
            data-slot="thread-answer-confirmation"
            ref={answerCommand.confirmationRef}
            tabIndex={-1}
            className={answerCommand.confirmation ? 'text-sm text-foreground' : 'sr-only'}
          >
            {answerCommand.confirmation}
          </p>
          {answerFeedbackAtReply ? null : answerCommand.feedback}
          <section
            aria-labelledby={comment ? undefined : threadPostsHeadingId}
            aria-label={comment?.title}
            className="min-w-0"
          >
            <ConversationBranches
              menuTools
              embedded={!!comment}
              commentHeader={commentHeader}
              replyComposer={{
                docked: phone && !!((!comment && replyTrigger) || (replyExpanded && currentPersonal && pageCurrent)),
                activity: !comment && liveThread && (
                  <div className="col-span-full flex min-w-0 flex-wrap items-center gap-x-3 empty:hidden">
                    <ThreadViewers threadId={liveThread} />
                    {!showBesideEditor && liveDiscussion}
                  </div>
                ),
                parentId: replyTarget.parentId,
                expanded: replyExpanded && Boolean(currentPersonal),
                trigger: comment && !resume ? null : replyTrigger,
                editor: replyEditor,
                receipt: replyReceipt,
              }}
              model={branches}
              complete={complete}
              streamOrder={sort ?? 'oldest'}
              onRefreshNewest={
                missingLatest && !replyPending
                  ? () => {
                      // A failed refresh leaves the current reading and draft available for another attempt.
                      void refreshPage().catch(() => {});
                    }
                  : undefined
              }
              onStreamOrder={
                onNavigate
                  ? (order) => onNavigate(threadCommentsHref(readingHref(undefined, undefined, order)))
                  : undefined
              }
              beforeReplies={pageCurrent ? stream.before : null}
              tail={
                !sort &&
                stream.next &&
                onNavigate &&
                client &&
                page.composed &&
                !cursorPending &&
                observationMatches &&
                thread.availability === 'available' &&
                thread.firstPost.availability === 'available' ? (
                  <ThreadTailEntry
                    key={pageCallbackRevision}
                    threadId={thread.id}
                    viewerId={signedInViewer ?? null}
                    isCurrent={isPageCallbackCurrent}
                    onLocated={(cursor) => {
                      if (isPageCallbackCurrent()) onNavigate(threadCommentsHref(readingHref(cursor ?? undefined)));
                    }}
                  />
                ) : null
              }
              findPage={pageCurrent && observationMatches ? { posts: replyParents, authors } : undefined}
              replySearchViewer={
                pageCurrent && observationMatches && parentReader
                  ? session === 'signed-out'
                    ? null
                    : signedInViewer
                  : undefined
              }
              thread={{ id: thread.id, title: displayTitle }}
              openingPostId={comment ? undefined : thread.firstPost.id}
              acceptedPostId={acceptedPostId}
              afterOpening={
                answer ? (
                  <AcceptedAnswerCard
                    card={answerCommand.card}
                    origin={originSubject && subjectReturn ? { threadId: thread.id, subjectReturn } : undefined}
                    answer={answer}
                    locale={getLocale()}
                    action={
                      <>
                        {readableDiscussion && !!thread.subjectIds?.length && (
                          <ReplyCorrection
                            key={JSON.stringify([answer.postId, answer.revisionId, sessionRevision])}
                            originSubject={originSubject}
                            reply={answer}
                            excerpt={answer.excerpt}
                            current={() => isPageCallbackCurrent() && observation.snapshot() === sessionRevision}
                          />
                        )}
                        {clearAnswer}
                      </>
                    }
                    opening={
                      opening?.availability === 'available' && opening.revisionId
                        ? { postId: opening.id, revisionId: opening.revisionId }
                        : undefined
                    }
                    isCurrent={() => isPageCallbackCurrent() && observation.snapshot() === sessionRevision}
                    onPage={acceptedPostId !== undefined}
                  />
                ) : (
                  clearAnswer
                )
              }
              pollReturn={pollReturn}
              subjectReturn={subjectReturn}
              scope={branchScope}
              findKey={JSON.stringify([
                thread.id,
                cursor,
                linkedPost,
                getLocale(),
                session,
                readerSubject,
                sessionRevision,
              ])}
              current={pageCurrent}
              placeReturn={placeReturn}
              isCurrent={() => isPageCallbackCurrent() && (parentReader?.current() ?? true)}
              hash={location.hash}
              history={router.history}
              listRef={postList}
              renderPost={(row, parentInPath, firstAnchor) => {
                const post = posts.posts[row.index]!;
                const source = stream.sources[row.index];
                const part = source?.page ?? page;
                const localIndex = source?.index ?? row.index;
                const firstPost = !comment && post.id === thread.firstPost.id;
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
                  part.composed !== undefined &&
                  observationMatches &&
                  'viewerReaction' in reactionSource &&
                  reactionSource.viewerReaction !== undefined;
                const reactionViewerAvailable = part.composed
                  ? composedReactionAvailable
                  : personalReaction?.state === 'ready';
                const reactionValue =
                  part.composed &&
                  observationMatches &&
                  'viewerReaction' in reactionSource &&
                  reactionSource.viewerReaction !== undefined
                    ? reactionSource.viewerReaction
                    : part.composed
                      ? null
                      : personalReaction?.state === 'ready'
                        ? personalReaction.value
                        : null;
                return (
                  <Post
                    openingActions={
                      !comment && branches.byId.get(thread.firstPost.id) === row
                        ? openingActions(firstAnchor)
                        : undefined
                    }
                    readerTools={firstPost && pageCurrent ? renderReaderTools?.(displayTitle, page) : undefined}
                    anchorId={row.anchorId}
                    pageIndex={row.index}
                    documentIndex={localIndex}
                    post={post}
                    interactivePilot={pageCurrent && thread.interactivePilot === true}
                    threadTitle={thread.title}
                    placeId={thread.placeId}
                    readAuthority={readAuthority}
                    historyReadAuthority={historyReadAuthority}
                    historySessionPending={session === 'unknown'}
                    {...(preserveHistoryOnConnect ? { connectingHistoryPost: sourcePage.posts.posts[row.index]! } : {})}
                    authors={part.authors === null ? null : authors}
                    postAuthors={part.authors}
                    composed={part.composed}
                    reactionFieldsAvailable={
                      !part.composed || ('reactions' in reactionSource && reactionSource.reactions !== undefined)
                    }
                    reactionViewerAvailable={reactionViewerAvailable}
                    mentions={
                      part.documentMentions
                        ? mentionsForThreadPost(part.documentMentions, post, localIndex)
                        : part.mentions
                    }
                    documentMedia={part.documentMedia}
                    now={now}
                    viewerId={commandViewerId ?? undefined}
                    personalReady={commandPersonalReady}
                    onChange={updatePost}
                    target={firstPost ? { kind: 'thread', id: thread.id } : { kind: 'post', id: post.id }}
                    counts={firstPost ? (thread.reactions ?? {}) : 'reactions' in post ? (post.reactions ?? {}) : {}}
                    value={reactionKinds.find((kind) => kind === reactionValue) ?? null}
                    signedIn={commandSession === 'signed-in'}
                    sessionKnown={commandSession === 'signed-in' || commandSession === 'signed-out'}
                    returnTo={returnTo}
                    verification={verification}
                    onMutation={onMutation}
                    onPageRefresh={part === page ? refreshPage : () => stream.refresh(part)}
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
                    parentInPath={parentInPath}
                    replyParents={replyParents}
                    replyParentReader={parentReader}
                    replyPending={replyPending || !replyAvailable}
                    replyUnavailable={guestReplyBlocked || !pageCurrent || (session !== 'signed-in' && !guestReply)}
                    guestReplyHref={guestReply && row.readable ? replyDestination(post.id) : undefined}
                    boardIntent={pageCurrent && exactPost === post.id ? board : undefined}
                    onReply={() => {
                      if (replyAvailable) selectReplyParent(post.id);
                    }}
                    onQuoteReply={
                      canFocusReply && currentPersonal?.viewerId && row.readable
                        ? (quote) => {
                            if (
                              !isPageCallbackCurrent() ||
                              currentWriteVisit.current !== writeVisit ||
                              observation.snapshot() !== sessionRevision ||
                              replyTargetRef.current !== replyTarget
                            )
                              return false;
                            if (!quoteReplyRef.current?.(quote)) return false;
                            // A started board reply can also be addressed to the discussion itself.
                            const keepTarget = 'board' in quote && replyState !== 'idle';
                            selectReplyParent(keepTarget ? replyTarget.parentId : (replyTarget.parentId ?? post.id));
                            return true;
                          }
                        : undefined
                    }
                    linkedReply={
                      readableDiscussion && reply && row.readable && !!thread.subjectIds?.length
                        ? { originSubject }
                        : undefined
                    }
                    acceptedAnswerAction={
                      answerOwner && reply && !alreadyAccepted ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="ui-control-sm"
                          disabled={answerCommand.disabled}
                          onClick={(event) =>
                            void answerCommand.send(reply, event.detail === 0 ? event.currentTarget : undefined)
                          }
                        >
                          {selected || selection?.canClear === true
                            ? m.thread_answer_replace()
                            : m.thread_answer_accept()}
                        </Button>
                      ) : null
                    }
                    acceptedAnswerFeedback={post.id === answerCommand.feedbackPost ? answerCommand.feedback : null}
                    subjects={part.provenanceSubjects}
                    currentVote={currentPersonal?.reviewVotes[post.id]}
                    review={firstPost && thread.kind === 'review'}
                    reviewScope={
                      firstPost &&
                      pageCurrent &&
                      thread.kind === 'discussion' &&
                      !thread.question &&
                      thread.subjectIds?.length === 1
                        ? { subjectId: thread.subjectIds[0]!, placeId: thread.placeId }
                        : undefined
                    }
                    openingTitle={
                      firstPost &&
                      (thread.visibility === 'published' ||
                        (thread.kind === 'review' && thread.visibility === 'protected'))
                        ? (thread.title ?? undefined)
                        : undefined
                    }
                    reviewPlace={
                      firstPost && thread.kind === 'review'
                        ? page.publicationPlace?.kind === 'global'
                          ? m.review_rating_global()
                          : (page.realm?.title ?? m.review_rating_board_realm())
                        : undefined
                    }
                  />
                );
              }}
            />
            {!posts.posts.length && !posts.next ? (
              <p role="status" className="py-4 text-muted-foreground">
                {m.thread_posts_empty()}
              </p>
            ) : null}
            {!comment && pageCurrent && openingOnly && !posts.next ? (
              <p role="status" className="py-4 text-sm text-muted-foreground">
                {noPublicReplies ? m.rwreplies_zero() : m.rw_discussion_no_replies()}
              </p>
            ) : null}
            {pageCurrent ? stream.edge : null}
          </section>
          {pageCurrent &&
          !currentPersonal &&
          !guestReplyBlocked &&
          (session === 'unavailable' || session === 'unknown' || (session === 'signed-in' && replyReadPending)) ? (
            <p role="status" className="px-1 text-sm text-muted-foreground">
              {session === 'unavailable' ? m.thread_reading_participation_unavailable() : m.thread_reading_preparing()}
            </p>
          ) : null}
        </div>
        {summary && realm ? (
          <aside
            aria-labelledby="thread-community-heading"
            className="min-w-0 border-t pt-4 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0"
          >
            <h2 id="thread-community-heading" className="mb-3 text-sm font-semibold">
              {m.thread_reading_about()}
            </h2>
            <Link
              to="/realms/$id"
              params={{ id: realm.id }}
              onClick={(event) => visitRealm(event, realm.id)}
              className="font-semibold underline-offset-4 hover:underline"
            >
              {realm.title}
            </Link>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{summary}</p>
          </aside>
        ) : null}
      </div>
    </article>
  );
  return (
    <PreviewScope identity={branchScope}>
      <ComparisonScope identity={branchScope}>{article}</ComparisonScope>
    </PreviewScope>
  );
}
