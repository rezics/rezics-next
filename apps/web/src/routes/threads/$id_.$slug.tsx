import { ThreadPublicationPin } from '../../community/realm-community/publication-controls';
import { subjectPublicationReturn } from '../../features/pages/subject-community-navigation';
import { FavoriteButton, ThreadFavoriteProvider } from '../../favorites/entry';
import { CommunityRouteNotFound, readCommunityRoute } from '../../community/protected-route';
import { RemovedPost } from '../../threads/post-removed';
import { ReplyContext, type ReplyParents } from '../../threads/reply-context';
import { draftFetch, InlinePostEditor, SignInPrompt } from '../../threads/composer';
import { erasePost, restorePost as restorePostAction, revisePost, type WriteFailure } from '../../threads/actions';
import type { ThreadSubject } from '../../threads/subjects';
import type { VoteCitation } from '../../threads/post-writes';
import { ConversationKind, ThreadReviewContext, publishedCitationsForPost } from '../../threads/thread-reading-context';
import { RevisionProvenance } from '../../threads/revision-provenance-view';
import { ReviewRatingSelection } from '../../threads/review-rating-selection';
import { exactRevisionHref, exactRevisionRoute } from '../../threads/exact-revision-href';
import { PostHistory } from '../../threads/post-history';
import type { ConversationReplyCount } from '../../threads/activity';
import { ReplyIcon } from 'lucide-react';
import { FeedActionBar, feedFeedbackEntries } from '../../features/feed/action-bar';
import { Byline } from '../../threads/byline';
import type { VerificationConfig } from '../../report/turnstile';
import { PostActions } from '../../report/content-actions';
import type { ThreadPost } from '../../threads/reads';
import type { PageAuthors } from '../../identity/read';
import type { ReactionKind } from '@rezics/ui/reactions';
import { undoToast } from '@rezics/ui/undo-toast';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { PostReadingFrame } from '../../threads/post-reading-frame';
import { ThreadPostReadingBody } from '../../threads/post-reading-body';
import type { DocumentMentions } from '../../document-body';
import type { ThreadDocumentMedia } from '../../threads/document-media-read';
import { ContentActions } from '@rezics/ui/content-actions';
import { cachedBrowserSession } from '../../session/browser-state';
import { useSession } from '../../session/query';
import { createFileRoute, redirect, useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { QueryClientContext, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { m } from '../../paraglide/messages.js';
import { deLocalizeUrl, extractLocaleFromUrl, getLocale } from '../../paraglide/runtime.js';
import { threadPageQuery, threadPersonalQuery } from '../../threads/thread-queries';
import { threadPageHead } from '../../threads/thread-head';
import {
  rememberThreadSlug,
  rememberedThreadSlug,
  sameThreadSlug,
  slugMatches,
  threadCommentsHref,
  threadLocation,
  threadPostsHeadingId,
  threadSearch,
  threadTitle,
} from '../../threads/thread-href';
import { BoardContext } from '../../threads/thread-context';
import { ThreadSubjects } from '../../threads/thread-subjects';
import { ThreadReading, type ThreadPageRefreshReason, type ThreadReadingPage } from '../../threads/thread-reading';
import {
  DiscussionPositionEntry,
  DiscussionPositionProvider,
  SaveDiscussionPosition,
} from '../../threads/thread-reading-position';
import { threadPageOperation, threadPageViewerMatches } from '../../threads/thread-page-advice';
import type { ThreadPageObservation } from '../../threads/thread-page';
import { ClosedErrorPage } from '../../shell/closed';
import { isThreadPageCursorError } from '../../threads/thread-page-errors';
import { ThreadPageError } from '../../threads/thread-page-error';
import { ThreadWatch } from '../../threads/thread-watch';
import {
  admittedBoardReturn,
  boardReturnMatches,
  boardReturnRestart,
  boardPreparedSearch,
} from '../../threads/board-navigation';
import { PageHeading } from '../../shell/page-heading';
import { AuthoringDepartureProvider } from '../../threads/authoring-departure';
import {
  postCommandSessionIdentity,
  postCommandSessionSource,
  PostCommandLifetime,
  type PostCommandBinding,
} from '../../threads/post-command-lifetime';
import {
  runThreadPageQuery,
  ThreadPageCaller,
  ThreadPageCallerRetired,
  useThreadPageCaller,
  type ThreadPageAdmission,
  type ThreadPageRefreshContinuation,
  type ThreadPageRouteIdentity,
} from '../../threads/thread-page-caller';

export const Route = createFileRoute('/threads/$id_/$slug')({
  staticData: { publicCache: true },
  validateSearch: threadSearch,
  loaderDeps: ({ search }) => threadSearch(search),
  loader: ({ params, deps, context }) => {
    const browserSession =
      context.credentialMode === 'anonymous' && typeof window !== 'undefined'
        ? cachedBrowserSession(context.queryClient)
        : undefined;
    const subject = browserSession?.state === 'signed-in' ? (browserSession.subject ?? undefined) : undefined;
    const credentialMode = subject ? 'session' : context.credentialMode;
    return readCommunityRoute(context.queryClient, credentialMode, async (mode, reader = subject) => {
      const known = rememberedThreadSlug(params.id);
      const expectedSlug = known !== undefined && slugMatches(params.slug, known) ? undefined : params.slug;
      const query = threadPageQuery(params.id, deps.cursor, mode, expectedSlug, deps.post, reader);
      const identity: ThreadPageRouteIdentity = {
        id: params.id,
        ...(deps.cursor === undefined ? {} : { cursor: deps.cursor }),
        ...(deps.post === undefined ? {} : { post: deps.post }),
        slug: params.slug,
        locale: getLocale(),
        credentialMode: mode,
      };
      const caller = ThreadPageCaller.capture(context.queryClient, identity, expectedSlug, query.queryKey);
      const page = await runThreadPageQuery(context.queryClient, caller, query, (guarded) =>
        context.queryClient.ensureQueryData(guarded),
      );
      caller.assertReadCurrent();
      if ('redirect' in page) {
        if (mode === 'anonymous') rememberThreadSlug(page.redirect.id, page.redirect.title);
        caller.assertReadCurrent();
        const href = threadLocation(
          getLocale(),
          page.redirect,
          deps.cursor,
          deps.post,
          {
            ...(deps.historyReturn ? { token: deps.historyReturn } : {}),
            ...(deps.historyRevision ? { revisionId: deps.historyRevision } : {}),
          },
          deps.boardReturn,
          deps.pollReturn,
          deps.subjectReturn,
        );
        caller.assertReadCurrent();
        caller.retireFromRouteChange();
        throw redirect(
          mode === 'anonymous'
            ? { href, statusCode: 301 }
            : { href, statusCode: 302, headers: { 'Cache-Control': 'private, no-store' } },
        );
      }
      const title = threadTitle(page.thread);
      caller.assertReadCurrent();
      if (mode === 'anonymous') rememberThreadSlug(page.thread.id, title);
      caller.assertReadCurrent();
      if (!sameThreadSlug(params.slug, title)) {
        const href = threadLocation(
          getLocale(),
          { id: page.thread.id, title },
          deps.cursor,
          deps.post,
          {
            ...(deps.historyReturn ? { token: deps.historyReturn } : {}),
            ...(deps.historyRevision ? { revisionId: deps.historyRevision } : {}),
          },
          deps.boardReturn,
          deps.pollReturn,
          deps.subjectReturn,
        );
        caller.assertReadCurrent();
        caller.retireFromRouteChange();
        throw redirect(
          mode === 'anonymous'
            ? { href, statusCode: 301 }
            : { href, statusCode: 302, headers: { 'Cache-Control': 'private, no-store' } },
        );
      }
      return {
        ...page,
        callerAdmission: caller.admission,
        indexable:
          mode === 'anonymous' &&
          deps.cursor === undefined &&
          deps.post === undefined &&
          deps.pollReturn === undefined &&
          page.thread.availability === 'available' &&
          page.thread.firstPost.availability === 'available',
      };
    });
  },
  head: ({ loaderData }) =>
    loaderData?.callerAdmission.identity.credentialMode === 'anonymous'
      ? threadPageHead(loaderData)
      : { meta: [{ name: 'robots', content: 'noindex, follow' }] },
  notFoundComponent: CommunityRouteNotFound,
  component: ThreadPage,
  errorComponent: (props) => {
    const { id } = Route.useParams();
    const { boardReturn } = Route.useSearch();
    if (
      props.error instanceof ThreadPageCallerRetired ||
      (props.error instanceof Error && props.error.name === 'CancelledError')
    )
      return <ThreadPage />;
    return isThreadPageCursorError(props.error) ? (
      <ThreadPageError threadId={id} boardReturn={boardReturn} />
    ) : (
      <ClosedErrorPage {...props} />
    );
  },
});

export function ThreadReadingHeader({
  page,
  title,
  watch,
  boardReturn,
  publicationReturn,
  boardReturnCurrent = true,
  isCurrent,
}: {
  page: ThreadReadingPage;
  title: string | null;
  watch?: ReactNode;
  boardReturn?: string | undefined;
  publicationReturn?: string | undefined;
  boardReturnCurrent?: boolean;
  isCurrent?: () => boolean;
}) {
  const publication = page.publicationPlace;
  const audience = publication?.audienceId;
  const board = !publication || (audience && page.board?.id === audience) ? page.board : undefined;
  const origin = board || !publication ? admittedBoardReturn(boardReturn) : undefined;
  const currentOrigin = origin && boardReturnCurrent && boardReturnMatches(origin, board?.id, getLocale());
  const subjectReturn = boardReturnCurrent
    ? (subjectPublicationReturn(publicationReturn, page.thread.subjectIds, getLocale(), audience) ??
      (currentOrigin ? boardPreparedSearch({ href: origin }, getLocale()).returnTo : undefined))
    : undefined;
  const restart = origin ? boardReturnRestart(origin) : undefined;
  return (
    <header
      data-slot="conversation-header"
      className="min-h-8 min-w-0 scroll-mt-24 space-y-5 px-1 [overflow-wrap:anywhere]"
    >
      <div data-slot="conversation-navigation" className="min-w-0 space-y-1">
        <BoardContext
          realm={page.realm}
          board={board}
          global={publication?.kind === 'global'}
          audience={Boolean(audience)}
          boardReturn={currentOrigin ? origin : undefined}
          prominent
        />
        {subjectReturn ? (
          <a
            data-slot="thread-subject-return"
            href={subjectReturn}
            className="inline-flex max-w-full items-center rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {m.subject_connections_return()}
          </a>
        ) : null}
        {currentOrigin ? (
          <a
            href={origin}
            className="inline-flex max-w-full items-center rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {m.board_reading_return()}
          </a>
        ) : origin ? (
          <div role="status" className="space-y-2 text-sm">
            <p>{m.board_reading_return_unavailable()}</p>
            {restart ? (
              <a href={restart} className="underline underline-offset-4">
                {m.board_reading_restart()}
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
      <div data-slot="conversation-identity" className="min-w-0 space-y-3">
        <ConversationKind kind={page.thread.kind} />
        <PageHeading className="max-w-[32ch] text-2xl leading-tight text-balance sm:text-3xl">
          {title ?? m.threads_untitled()}
        </PageHeading>
        {watch ? (
          <div data-slot="thread-watch-entry" className="flex min-w-0 flex-wrap items-center gap-2">
            {watch}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {page.thread.availability === 'available' && page.thread.firstPost.availability === 'available' ? (
            <FavoriteButton />
          ) : null}
          {boardReturnCurrent && publication && page.thread.firstPost.availability === 'available' ? (
            <ThreadPublicationPin
              placeId={publication.id}
              kind={page.thread.kind}
              {...(audience ? { audienceId: audience } : {})}
              threadId={page.thread.id}
              sourceRevisionId={page.thread.firstPost.revisionId}
              title={title ?? m.threads_untitled()}
              {...(isCurrent ? { isCurrent } : {})}
            />
          ) : null}
          <DiscussionPositionEntry thread={{ id: page.thread.id, title }} boardReturn={origin} />
        </div>
      </div>
      <div data-slot="conversation-subject-context" className="min-w-0 space-y-3">
        <ThreadSubjects subjects={page.subjects} />
        <ThreadReviewContext
          context={page.reviewContext}
          thread={page.thread}
          posts={page.posts.posts}
          cursor={page.composed?.query.cursor}
          boardReturn={boardReturn}
          locale={getLocale()}
        />
      </div>
      {page.linkedPostUnavailable ? (
        <div data-slot="conversation-status" role="status" className="space-y-2">
          <p>{m.thread_post_unavailable()}</p>
          <a
            href={threadLocation(getLocale(), { id: page.thread.id, title }, undefined, undefined, undefined, origin)}
            className="underline"
          >
            {m.thread_posts_heading()}
          </a>
        </div>
      ) : null}
    </header>
  );
}

type ActiveThreadRefresh = {
  active: boolean;
  accepted: boolean;
  provider: QueryClient;
  navigationPath?: string;
  navigationAuthorized?: boolean;
  continuation?: ThreadPageRefreshContinuation;
  nextCaller?: ThreadPageCaller;
  invalidate(): void;
  retire(): void;
};

function ThreadPage() {
  const loadedPage = Route.useLoaderData();
  const [refreshed, setRefreshed] = useState<{
    source: typeof loadedPage;
    scope: object;
    page: ThreadReadingPage;
    admission: ThreadPageAdmission;
  }>();
  const [postIds, setPostIds] = useState(() => loadedPage.posts.posts.map((post) => post.id));
  const { state: session, subject } = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const routeLoading = useRouterState({ select: (state) => state.isLoading });
  const location = useLocation();
  const id = Route.useParams().id;
  const slug = Route.useParams().slug;
  const search = threadSearch(Route.useSearch());
  const { cursor, post, boardReturn, pollReturn } = search;
  const locale = getLocale();
  const resume = threadLocation(
    locale,
    { id },
    cursor,
    post,
    {
      ...(search.historyReturn ? { token: search.historyReturn } : {}),
      ...(search.historyRevision ? { revisionId: search.historyRevision } : {}),
    },
    boardReturn,
    pollReturn,
  );
  const returnTo = location.hash.replace(/^#/, '') === 'reply' ? `${resume.split('#')[0]}#reply` : resume;
  const routeSearch = JSON.stringify(location.search);
  const routeScope = useMemo(() => ({}), [id, cursor, post, slug, locale, location.pathname, routeSearch, queryClient]);
  const readScope = useMemo(() => ({}), [routeScope, loadedPage.callerAdmission.id]);
  const activeRefresh = refreshed?.source === loadedPage && refreshed.scope === readScope ? refreshed : undefined;
  const activePage = activeRefresh?.page ?? loadedPage;
  const activeAdmission = activeRefresh?.admission ?? loadedPage.callerAdmission;
  // History prepares its own reader. Replacing page advice for the same route and disclosure keeps that visit.
  const historyReadAuthority = useMemo(
    () => ({}),
    [
      routeScope,
      activePage.thread.boardId,
      activePage.thread.securityRevision,
      activePage.composed?.target.boardSecurityRevision,
    ],
  );
  const identity = useMemo<ThreadPageRouteIdentity>(
    () => ({
      id,
      ...(cursor === undefined ? {} : { cursor }),
      ...(post === undefined ? {} : { post }),
      slug,
      locale,
      credentialMode: activeAdmission.identity.credentialMode,
    }),
    [id, cursor, post, slug, locale, activeAdmission.identity.credentialMode],
  );
  const binding = useThreadPageCaller(activeAdmission, activePage, identity);
  const caller = binding.caller;
  const callbackRevision = JSON.stringify([
    caller?.admission.id ?? null,
    caller?.sessionRevision ?? 0,
    caller?.connectionTicket ?? 0,
  ]);
  const callbackTicket = useMemo(
    () => caller?.captureEffects(),
    [caller, caller?.sessionRevision, caller?.connectionTicket],
  );
  const isCallbackCurrent = () => !!caller && !!callbackTicket && caller.isEffectTicketCurrent(callbackTicket);
  const pageIsPrivate = activeAdmission.identity.credentialMode === 'session' || activePage.viewerId !== undefined;
  const currentPageUnavailable =
    !binding.current ||
    locale !== activeAdmission.identity.locale ||
    (pageIsPrivate &&
      activePage.viewerId !== undefined &&
      (session !== 'signed-in' || activePage.viewerId !== subject));
  const mountedPublicRoute = useRef<object | undefined>(undefined);
  const preserveHistoryOnConnect =
    currentPageUnavailable &&
    mountedPublicRoute.current === routeScope &&
    session === 'signed-in' &&
    !!subject &&
    activePage.viewerId === subject &&
    caller?.awaitsFirstConnection() === true;
  useLayoutEffect(() => {
    mountedPublicRoute.current = !currentPageUnavailable && activeAdmission.publicRead ? routeScope : undefined;
  }, [activeAdmission.publicRead, currentPageUnavailable, routeScope]);
  const rereadForSession =
    session === 'signed-in' &&
    !!subject &&
    !currentPageUnavailable &&
    activeAdmission.identity.credentialMode === 'anonymous' &&
    activePage.composed?.viewer.kind === 'anonymous';
  const rereadAdmission = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!rereadForSession || routeLoading || rereadAdmission.current === activeAdmission.id) return;
    // The public page can render immediately. Reply advice needs a page read for the current account.
    rereadAdmission.current = activeAdmission.id;
    void router.invalidate({ filter: (match) => match.routeId === Route.id });
  }, [activeAdmission.id, rereadForSession, routeLoading, router]);
  const page = activePage;
  const personalOptions = useMemo(() => threadPersonalQuery(id, cursor, postIds), [id, cursor, postIds]);
  const personalAttempt = useMemo(() => {
    if (!caller || caller.isRetired()) return undefined;
    try {
      return caller.beginPersonalRead(personalOptions.queryKey, JSON.stringify([id, cursor ?? null, ...postIds]));
    } catch (error) {
      if (error instanceof ThreadPageCallerRetired) return undefined;
      throw error;
    }
  }, [
    caller,
    personalOptions.queryKey,
    id,
    cursor,
    postIds,
    caller?.sessionRevision,
    caller?.connectionTicket,
    caller?.personalRevision,
  ]);
  const personalAdmitted = !!caller && !caller.isRetired();
  const personalQuery = useQuery({
    ...personalOptions,
    queryKey: personalAdmitted ? personalOptions.queryKey : ['thread-personal', 'inactive', id],
    gcTime: 0,
    enabled:
      session === 'signed-in' &&
      personalAdmitted &&
      binding.current &&
      !!caller?.personalSessionReady() &&
      !!caller?.isConnectedCurrent(),
    structuralSharing: false,
    queryFn: async (context) => {
      if (!caller || !personalAttempt) throw new ThreadPageCallerRetired();
      const original = personalOptions.queryFn;
      if (!original) throw new ThreadPageCallerRetired();
      return caller.readPersonal(personalAttempt, () => original(context));
    },
  });
  const personal =
    session === 'signed-in' && subject && caller && personalAttempt
      ? (caller.selectPersonal(personalQuery.data, personalAttempt) as typeof personalQuery.data)
      : undefined;
  const currentProvider = useRef(queryClient);
  currentProvider.current = queryClient;
  const currentRead = useRef<{ scope: object; sequence: number; operation?: ActiveThreadRefresh }>({
    scope: readScope,
    sequence: 0,
  });
  const retiredReadOperations = useRef<ActiveThreadRefresh[]>([]);
  if (currentRead.current.scope !== readScope) {
    if (currentRead.current.operation) retiredReadOperations.current.push(currentRead.current.operation);
    currentRead.current = { scope: readScope, sequence: 0 };
  }
  const retireObsoleteOperation = (operation: ActiveThreadRefresh) => {
    if (operation.accepted && operation.navigationAuthorized && currentProvider.current === operation.provider) {
      operation.invalidate();
      return;
    }
    operation.retire();
  };
  useLayoutEffect(() => {
    for (const operation of retiredReadOperations.current.splice(0)) retireObsoleteOperation(operation);
  }, [readScope]);
  useLayoutEffect(() => {
    if (personalAdmitted) return;
    queryClient.removeQueries({ queryKey: personalOptions.queryKey, exact: true });
  }, [personalAdmitted, personalOptions.queryKey, queryClient]);
  const routeRevision = useRef(0);
  const callerRef = useRef(caller);
  callerRef.current = caller;
  useLayoutEffect(() => {
    const unsubscribe = router.subscribe('onBeforeLoad', ({ toLocation }) => {
      const operation = currentRead.current.operation;
      if (operation?.accepted && operation.navigationPath === toLocation.pathname) {
        operation.navigationAuthorized = true;
        return;
      }
      routeRevision.current++;
      currentRead.current.sequence++;
      operation?.retire();
      const samePlace =
        toLocation.pathname === router.state.location.pathname &&
        JSON.stringify(toLocation.search) === JSON.stringify(router.state.location.search);
      const localeChanged = getLocale() !== callerRef.current?.admission.identity.locale;
      if (!samePlace || localeChanged) callerRef.current?.retireMounted();
    });
    return () => {
      unsubscribe();
      if (currentRead.current.operation) retireObsoleteOperation(currentRead.current.operation);
    };
  }, [router]);
  const mounted = useRef(true);
  const mountedGeneration = useRef(0);
  useEffect(() => {
    mounted.current = true;
    mountedGeneration.current++;
    return () => {
      mounted.current = false;
      mountedGeneration.current++;
      if (currentRead.current.operation) retireObsoleteOperation(currentRead.current.operation);
    };
  }, []);
  useEffect(() => {
    if (isCallbackCurrent()) setPostIds(page.posts.posts.map((post) => post.id));
  }, [page.posts, callbackRevision, caller?.connectionTicket]);

  useEffect(() => {
    if (isCallbackCurrent() && !location.hash.replace(/^#/, '')) window.scrollTo?.(0, 0);
  }, [location]);

  async function refreshThreadQueries() {
    if (!isCallbackCurrent()) throw new ThreadPageCallerRetired();
    await queryClient.invalidateQueries({ queryKey: ['thread-page', id] });
    if (!isCallbackCurrent()) throw new ThreadPageCallerRetired();
    await queryClient.invalidateQueries({ queryKey: ['thread-personal', id] });
    if (!isCallbackCurrent()) throw new ThreadPageCallerRetired();
  }

  async function refreshThreadPage(recovery = false, reason?: ThreadPageRefreshReason) {
    if (!recovery && (!isCallbackCurrent() || !caller || !callbackTicket)) throw new ThreadPageCallerRetired();
    // An owner can edit from an anonymous SSR page before the signed-in reader connects.
    const freshAdmission =
      recovery ||
      (reason === 'discussion-title' &&
        activeAdmission.identity.credentialMode === 'anonymous' &&
        session === 'signed-in');
    const currentCaller = caller;
    const currentTicket = callbackTicket;
    const read = currentRead.current;
    const sequence = ++read.sequence;
    if (read.operation?.accepted) read.operation.invalidate();
    else read.operation?.retire();
    const mode = session === 'signed-in' ? 'session' : 'anonymous';
    const query = threadPageQuery(id, cursor, mode, undefined, post);
    const nextIdentity: ThreadPageRouteIdentity = {
      id,
      ...(cursor === undefined ? {} : { cursor }),
      ...(post === undefined ? {} : { post }),
      slug,
      locale,
      credentialMode: mode,
    };
    const nextCaller = ThreadPageCaller.capture(queryClient, nextIdentity, undefined, query.queryKey);
    let continuation: ThreadPageRefreshContinuation;
    try {
      continuation = freshAdmission
        ? nextCaller.beginRefreshContinuation({ session: nextCaller.admission.session })
        : currentCaller!.beginRefreshContinuation(currentTicket!);
    } catch (error) {
      nextCaller.retireFromRouteChange();
      throw error;
    }
    const routeTicket = routeRevision.current;
    const mountedTicket = mountedGeneration.current;
    let accepted = false;
    const operation: ActiveThreadRefresh = {
      active: true,
      accepted: false,
      provider: queryClient,
      continuation,
      nextCaller,
      invalidate() {
        if (!this.active) return;
        this.active = false;
        continuation.invalidate();
      },
      retire() {
        this.invalidate();
        nextCaller.retireFromRouteChange();
      },
    };
    read.operation = operation;
    const routeIsCurrent = () =>
      operation.active &&
      mounted.current &&
      mountedGeneration.current === mountedTicket &&
      currentProvider.current === queryClient &&
      continuation.client === queryClient &&
      continuation.sourceId === nextCaller.clientSourceId &&
      getLocale() === locale &&
      routeRevision.current === routeTicket &&
      currentRead.current === read &&
      read.scope === readScope &&
      read.sequence === sequence &&
      read.operation === operation &&
      router.state.location.pathname === location.pathname &&
      JSON.stringify(router.state.location.search) === routeSearch;
    const sourceSession = freshAdmission ? nextCaller.admission.session : currentTicket!.session;
    const boundaryPeers = freshAdmission ? [] : [nextCaller];
    const current = () =>
      routeIsCurrent() &&
      continuation.isCurrent() &&
      nextCaller.isRefreshContinuationCurrent({ session: sourceSession });
    nextCaller.setRefreshGuard(() => routeIsCurrent() && (freshAdmission || continuation.isCurrent()));
    try {
      if (freshAdmission && !routeIsCurrent()) throw new ThreadPageCallerRetired();
      await continuation.runOwnedCacheBoundary(
        'cancel',
        () => queryClient.cancelQueries({ queryKey: ['thread-page', id] }, { silent: true, revert: true }),
        boundaryPeers,
      );
      if (!current()) throw new Error('Thread reader changed');
      // Retire pre-command pages as well as in-flight reads, so navigation cannot reuse their old bodies.
      await continuation.runOwnedCacheBoundary(
        'remove',
        () => queryClient.removeQueries({ queryKey: ['thread-page', id] }),
        boundaryPeers,
      );
      if (!current()) throw new Error('Thread reader changed');
      continuation.handoffQueryAuthority(!freshAdmission);
      const updated = await runThreadPageQuery(
        queryClient,
        nextCaller,
        query,
        (guarded) => queryClient.fetchQuery({ ...guarded, staleTime: 0, retry: false }),
        continuation,
      );
      if (!current() || 'redirect' in updated) throw new Error('Current thread page unavailable');
      if (session === 'signed-in' && updated.viewerId !== undefined && (!subject || updated.viewerId !== subject))
        throw new Error('Current thread reader unavailable');
      nextCaller.assertReadCurrent();
      const destination = threadLocation(
        locale,
        { id: updated.thread.id, title: updated.thread.title },
        cursor,
        post,
        {
          ...(search.historyReturn ? { token: search.historyReturn } : {}),
          ...(search.historyRevision ? { revisionId: search.historyRevision } : {}),
        },
        boardReturn,
        pollReturn,
        search.subjectReturn,
      );
      if (!current()) throw new Error('Thread reader changed');
      accepted = true;
      operation.accepted = true;
      nextCaller.setRefreshGuard(routeIsCurrent);
      const publicationCurrent = () =>
        routeIsCurrent() && nextCaller.isRefreshContinuationCurrent({ session: sourceSession });
      if (!publicationCurrent()) throw new Error('Thread reader changed');
      setRefreshed({ source: loadedPage, scope: readScope, page: updated, admission: nextCaller.admission });
      if (!publicationCurrent()) throw new Error('Thread reader changed');
      if (mode === 'anonymous') rememberThreadSlug(updated.thread.id, updated.thread.title);
      if (!publicationCurrent()) throw new Error('Thread reader changed');
      const destinationLocation = deLocalizeUrl(new URL(destination, window.location.origin));
      if (destinationLocation.pathname !== location.pathname) {
        operation.navigationPath = destinationLocation.pathname;
        const currentAnchor = location.hash.replace(/^#/, '');
        const hash =
          currentAnchor === 'reply' || currentAnchor === threadPostsHeadingId
            ? `#${currentAnchor}`
            : destinationLocation.hash;
        await router.navigate({
          to: `${destinationLocation.pathname}${destinationLocation.search}${hash}`,
          replace: true,
        });
        if (
          !operation.navigationAuthorized ||
          routeRevision.current !== routeTicket ||
          currentProvider.current !== queryClient ||
          mountedGeneration.current !== mountedTicket ||
          getLocale() !== locale ||
          (operation.active && !continuation.isCurrent()) ||
          router.state.location.pathname !== destinationLocation.pathname ||
          JSON.stringify(router.state.location.search) !== routeSearch
        )
          throw new Error('Thread navigation changed');
      }
      return updated;
    } finally {
      if (!accepted) nextCaller.retireFromRouteChange();
      nextCaller.clearRefreshGuard();
      continuation.release();
      operation.invalidate();
      if (read.operation === operation) delete read.operation;
    }
  }

  useLayoutEffect(() => {
    if (getLocale() === activeAdmission.identity.locale) return;
    callerRef.current?.retireMounted();
    currentRead.current.operation?.retire();
  }, [locale, activeAdmission.identity.locale]);
  return (
    <AuthoringDepartureProvider sessionBound="subject">
      {currentPageUnavailable ? (
        <div role="alert" className="mx-auto max-w-3xl space-y-3 p-4">
          <p>{m.thread_post_unavailable()}</p>
          <Button onClick={() => void refreshThreadPage(true).catch(() => {})}>{m.thread_post_refresh()}</Button>
        </div>
      ) : null}
      <ThreadFavoriteProvider
        pageOwner={callbackRevision}
        threadId={id}
        postIds={[page.thread.firstPost.id, ...postIds]}
        pageReady={
          page.thread.kind === 'discussion' &&
          binding.current &&
          !currentPageUnavailable &&
          session === 'signed-in' &&
          !!caller &&
          caller.personalSessionReady() &&
          caller.isConnectedCurrent()
        }
        isCurrent={isCallbackCurrent}
      >
        <DiscussionPositionProvider
          threadId={id}
          viewerId={subject}
          admitted={
            binding.current &&
            !currentPageUnavailable &&
            session === 'signed-in' &&
            !!caller &&
            caller.personalSessionReady() &&
            caller.isConnectedCurrent()
          }
          visitKey={callbackRevision}
          isCurrent={isCallbackCurrent}
        >
          <ThreadReading
            key={id}
            page={page}
            readAuthority={readScope}
            historyReadAuthority={historyReadAuthority}
            preserveHistoryOnConnect={preserveHistoryOnConnect}
            activityQueryKey={activeAdmission.queryKey}
            readerSubject={subject}
            Post={ThreadReadingPost}
            signedOut={<SignInPrompt returnTo={returnTo} label={m.threads_sign_in_to_reply()} />}
            personal={personal}
            session={session}
            pageCurrent={!currentPageUnavailable}
            pageCallbackRevision={callbackRevision}
            isPageCallbackCurrent={isCallbackCurrent}
            returnTo={returnTo}
            renderHeader={(title, visiblePage) => (
              <ThreadReadingHeader
                page={visiblePage}
                title={title}
                boardReturn={boardReturn}
                publicationReturn={search.subjectReturn}
                isCurrent={isCallbackCurrent}
                boardReturnCurrent={!currentPageUnavailable}
                watch={
                  <ThreadWatch
                    key={JSON.stringify([visiblePage.thread.id, subject ?? null, callbackRevision])}
                    threadId={visiblePage.thread.id}
                    session={session}
                    sessionKnown={session !== 'unknown'}
                    viewerId={subject ?? undefined}
                    sessionStamp={callbackRevision}
                    readAuthority={readScope}
                    admitted={
                      binding.current &&
                      !currentPageUnavailable &&
                      (session !== 'signed-in' ||
                        (!!caller && caller.personalSessionReady() && caller.isConnectedCurrent()))
                    }
                    {...(visiblePage.composed && threadPageViewerMatches(visiblePage.composed, subject)
                      ? {
                          observation: visiblePage.composed,
                          ...(visiblePage.composed.currentness.watch === 'current' &&
                          visiblePage.composed.watch.state === 'current'
                            ? { initialWatching: visiblePage.composed.watch.watching }
                            : {}),
                        }
                      : {})}
                    returnTo={returnTo}
                    isCurrent={isCallbackCurrent}
                    refreshAdvice={async () => {
                      await refreshThreadPage();
                    }}
                  />
                }
              />
            )}
            onMutation={refreshThreadQueries}
            onPageRefresh={(reason) => refreshThreadPage(false, reason)}
            onPostIdsChange={setPostIds}
          />
        </DiscussionPositionProvider>
      </ThreadFavoriteProvider>
    </AuthoringDepartureProvider>
  );
}

function postDeleteFailureText(failure: WriteFailure): string {
  return failure.reason === 'closed' ? m.thread_write_closed() : m.thread_delete_failure();
}

function threadPostShareLocation(locale: string, post: Pick<ThreadPost, 'id' | 'threadId'>, title?: string | null) {
  const thread = title === undefined ? { id: post.threadId } : { id: post.threadId, title };
  return threadLocation(locale, thread, undefined, post.id);
}

export function copyThreadPostLink(post: Pick<ThreadPost, 'id' | 'threadId'>, title?: string | null): Promise<void> {
  const locale = extractLocaleFromUrl(window.location.href) ?? getLocale();
  const href = threadPostShareLocation(locale, post, title);
  return navigator.clipboard.writeText(new URL(href, window.location.origin).href);
}

export function ThreadReadingPost({
  post,
  threadTitle,
  pageIndex,
  composed,
  reactionFieldsAvailable = true,
  reactionViewerAvailable = true,
  readAuthority,
  historyReadAuthority = readAuthority,
  connectingHistoryPost,
  historySessionPending = false,
  authors,
  mentions,
  documentMedia,
  now,
  viewerId,
  personalReady,
  onChange,
  anchorId,
  target,
  counts,
  value,
  signedIn,
  sessionKnown = true,
  returnTo,
  verification,
  onMutation,
  onPageRefresh,
  onOpeningPostChange,
  replyParents,
  replyParentReader,
  replyCount,
  replyPending,
  onReply,
  acceptedAnswerAction,
  acceptedAnswerFeedback,
  subjects,
  currentVote,
  review,
  discussionTitle,
}: {
  post: ThreadPost;
  threadTitle?: string | null | undefined;
  pageIndex: number;
  composed?: ThreadPageObservation | undefined;
  reactionFieldsAvailable?: boolean;
  reactionViewerAvailable?: boolean;
  readAuthority?: object | undefined;
  historyReadAuthority?: object | undefined;
  connectingHistoryPost?: ThreadPost;
  historySessionPending?: boolean;
  authors: PageAuthors;
  mentions: DocumentMentions;
  documentMedia?: ThreadDocumentMedia | undefined;
  now: string;
  viewerId: string | undefined;
  personalReady: boolean;
  onChange: (post: ThreadPost) => void;
  anchorId: string;
  target: { kind: 'thread' | 'post'; id: string };
  counts: Partial<Record<ReactionKind, number>>;
  value: ReactionKind | null;
  signedIn: boolean;
  sessionKnown?: boolean;
  returnTo: string;
  verification: VerificationConfig;
  onMutation: () => Promise<void>;
  onPageRefresh: (reason?: ThreadPageRefreshReason) => Promise<ThreadReadingPage | undefined>;
  onOpeningPostChange: (restored: boolean) => void;
  replyParents: ReplyParents;
  replyParentReader?: import('../../threads/reply-context').ReplyParentReader | undefined;
  replyCount?: ConversationReplyCount | undefined;
  replyPending: boolean;
  onReply: () => void;
  acceptedAnswerAction?: ReactNode;
  acceptedAnswerFeedback?: ReactNode;
  subjects: ThreadSubject[];
  currentVote: VoteCitation | undefined;
  review: boolean;
  discussionTitle?: string | undefined;
}) {
  const router = useRouter();
  const historyOriginHref = useRouterState({ select: (state) => state.location.publicHref });
  const historyOrigin = new URL(historyOriginHref, 'https://rezics.invalid');
  const composedViewerCurrent = !composed || threadPageViewerMatches(composed, viewerId);
  const canReact =
    !composed ||
    (composedViewerCurrent &&
      threadPageOperation(composed, target, `${target.kind}.set_reaction`, post) === 'available' &&
      threadPageOperation(composed, target, `${target.kind}.clear_reaction`, post) === 'available');
  const reactionsAvailable = reactionFieldsAvailable && (!composed || composed.currentness.reactions === 'current');
  const [editing, setEditing] = useState(false);
  const [editSelectionLocked, setEditSelectionLocked] = useState(false);
  const [editCitations, setEditCitations] = useState<VoteCitation[] | undefined>();
  const [editKey, setEditKey] = useState('');
  const [titleReadback, setTitleReadback] = useState<{ owner: PostCommandLifetime; pending: boolean }>();
  const [restoreError, setRestoreError] = useState('');
  const [existingReviewId, setExistingReviewId] = useState<string>();
  const [, updateIntent] = useState(0);
  const [removedMinHeight, setRemovedMinHeight] = useState<number>();
  const menuButton = useRef<HTMLButtonElement>(null);
  const itemElement = useRef<HTMLLIElement>(null);
  const editOwner = useRef<{ lifetime: PostCommandLifetime; ticket: number; key: string } | undefined>(undefined);
  const queryClient = useContext(QueryClientContext);
  const sessionSource = useMemo(() => postCommandSessionSource(queryClient), [queryClient]);
  const sessionRevision = useSyncExternalStore(
    sessionSource.subscribe,
    sessionSource.snapshot,
    sessionSource.serverSnapshot,
  );
  const sessionRecord = sessionSource.read();
  const previousLifetime = useRef<PostCommandLifetime | undefined>(undefined);
  const originalDeleteContinuation = previousLifetime.current?.continuesAfterOwnWrite(post) ?? false;
  const authorId = 'authorId' in post ? (post.authorId ?? undefined) : undefined;
  const postRevisionId = 'revisionId' in post ? post.revisionId : undefined;
  const binding: PostCommandBinding = {
    client: queryClient,
    source: sessionSource,
    sourceRevision: sessionRevision,
    session: sessionRecord,
    readAuthority,
    postId: post.id,
    threadId: post.threadId,
    revisionId: originalDeleteContinuation ? previousLifetime.current!.revisionId : postRevisionId,
    authorId: authorId ?? (originalDeleteContinuation ? previousLifetime.current!.binding.authorId : undefined),
    availability: originalDeleteContinuation ? previousLifetime.current!.binding.availability : post.availability,
    restorableUntil: originalDeleteContinuation
      ? previousLifetime.current!.binding.restorableUntil
      : 'restorableUntil' in post
        ? post.restorableUntil
        : undefined,
    target,
    signedIn,
    personalReady,
    viewerId,
  };
  const bindingRef = useRef(binding);
  bindingRef.current = binding;
  const lifetime = useMemo(
    () => new PostCommandLifetime(binding, () => bindingRef.current),
    [
      queryClient,
      sessionSource,
      sessionRevision,
      postCommandSessionIdentity(sessionRecord),
      readAuthority,
      post.id,
      post.threadId,
      binding.revisionId,
      binding.authorId,
      binding.availability,
      binding.restorableUntil,
      target.kind,
      target.id,
      signedIn,
      personalReady,
      viewerId,
    ],
  );
  const historyPost = connectingHistoryPost?.id === post.id ? connectingHistoryPost : post;
  const historyRevisionId = historyPost.availability === 'available' ? historyPost.revisionId : undefined;
  const historySecurityRevision = historyPost.availability === 'available' ? historyPost.securityRevision : undefined;
  const historyScope = useMemo(
    () => ({}),
    [
      historyReadAuthority,
      signedIn,
      personalReady,
      viewerId,
      post.id,
      post.threadId,
      historyRevisionId,
      historySecurityRevision,
      target.kind,
      target.id,
    ],
  );
  // The public page can hydrate before the browser knows which reader owns the first click.
  const historyReady = !historySessionPending && !editing && Boolean(historyRevisionId);
  const mountedHistory = useRef<object | undefined>(undefined);
  useLayoutEffect(() => {
    if (!connectingHistoryPost) mountedHistory.current = historyReady ? historyScope : undefined;
  }, [connectingHistoryPost, historyReady, historyScope]);
  // The list stays inert while its new caller connects. Keep only a matching history visit already mounted.
  const showHistory = historyReady && (!connectingHistoryPost || mountedHistory.current === historyScope);
  previousLifetime.current = lifetime;
  useSyncExternalStore(lifetime.subscribe, lifetime.snapshot, lifetime.serverSnapshot);
  useLayoutEffect(() => lifetime.connect(), [lifetime]);
  const ticket = lifetime.connectionTicket;
  const intent = lifetime.intent;
  const current = (owner = lifetime, ownerTicket = ticket) => owner.isCurrent(ownerTicket);
  const commandReady = (owner = lifetime, ownerTicket = ticket) => owner.isCommandReady(ownerTicket);
  const titleReadbackCurrent = titleReadback?.owner === lifetime;
  const feedbackLifetime = useRef(lifetime);
  useEffect(() => {
    setRestoreError('');
    setExistingReviewId(undefined);
    feedbackLifetime.current = lifetime;
  }, [lifetime]);
  const restoreMenuFocus = useRef(false);
  const restorePostFocus = useRef(false);
  const ownsPost = viewerId !== undefined && post.availability === 'available' && authorId === viewerId;

  useEffect(() => {
    if (!current()) {
      restoreMenuFocus.current = false;
      restorePostFocus.current = false;
      return;
    }
    if (restoreMenuFocus.current && !editing) {
      if (menuButton.current) {
        restoreMenuFocus.current = false;
        menuButton.current.focus();
      } else if (post.availability !== 'available') {
        restoreMenuFocus.current = false;
        itemElement.current?.focus();
      }
    }
    if (restorePostFocus.current && !editing && post.availability === 'available') {
      restorePostFocus.current = false;
      itemElement.current?.focus();
    }
  }, [editing, post.availability, lifetime, ticket]);

  const labels = {
    moreActions: m.thread_content_more_actions(),
    copyLink: m.thread_content_copy_link(),
    edit: m.thread_content_edit(),
    delete: m.thread_content_delete(),
    deleteTitle: m.thread_delete_title(),
    deleteDescription: m.thread_delete_description(),
    confirmDelete: m.thread_delete_confirm(),
    cancel: m.thread_delete_cancel(),
    deleteFailure: m.thread_delete_failure(),
  };

  const actionHref = threadLocation(
    getLocale(),
    { id: post.threadId, ...(threadTitle === undefined ? {} : { title: threadTitle }) },
    undefined,
    target.kind === 'post' ? post.id : undefined,
    undefined,
    threadSearch(Object.fromEntries(historyOrigin.searchParams)).boardReturn,
  );
  const replyShareTitle = target.kind === 'post' ? threadTitle : undefined;
  const replyShareHref =
    target.kind === 'post' ? threadPostShareLocation(getLocale(), post, replyShareTitle) : undefined;

  async function copyLink() {
    await copyThreadPostLink(post, replyShareTitle);
  }

  function cancelEdit() {
    if (current()) restoreMenuFocus.current = true;
    editOwner.current = undefined;
    setEditing(false);
  }

  async function refreshRevisedTitle(owner: PostCommandLifetime, ownerTicket: number) {
    if (!current(owner, ownerTicket)) return;
    setTitleReadback({ owner, pending: true });
    try {
      await onPageRefresh('discussion-title');
      if (current(owner, ownerTicket)) setTitleReadback(undefined);
    } catch {
      if (current(owner, ownerTicket)) setTitleReadback({ owner, pending: false });
    }
  }

  async function refreshCurrentPost(owner = lifetime, ownerTicket = ticket) {
    if (!current(owner, ownerTicket)) return;
    const command = owner.intent;
    const read = ++command.read;
    try {
      if (!current(owner, ownerTicket) || command.read !== read) return;
      const page = await onPageRefresh();
      if (!current(owner, ownerTicket) || command.read !== read) return;
      if (!page || page.viewerId !== owner.binding.viewerId) throw new Error('Current thread page unavailable');
      command.locallyDeleted = false;
      const refreshedPost = page.posts.posts.find((item) => item.id === owner.binding.postId);
      if (refreshedPost?.availability === 'erased') command.restoreApplied = false;
      if (!current(owner, ownerTicket) || command.read !== read) return;
      setRestoreError('');
      return refreshedPost;
    } catch {
      if (current(owner, ownerTicket) && command.read === read) {
        setRestoreError(
          command.restoreApplied
            ? m.thread_post_restore_read_failure()
            : command.restoreUncertain
              ? m.thread_post_restore_unknown()
              : m.thread_post_delete_read_failure(),
        );
      }
      return;
    }
  }

  function hasRestoreEligibility(value: ThreadPost | undefined) {
    if (!value || value.availability !== 'erased') return false;
    if (!('restorableUntil' in value) || !value.restorableUntil) return false;
    const deadline = new Date(value.restorableUntil).getTime();
    return Number.isFinite(deadline) && Date.now() < deadline;
  }

  async function restoreRemovedPost(owner = lifetime, ownerTicket = ticket, expectedEpisode = owner.intent.episode) {
    const command = owner.intent;
    if (
      !commandReady(owner, ownerTicket) ||
      command.episode !== expectedEpisode ||
      command.restorePending ||
      !(command.locallyDeleted || hasRestoreEligibility(post) || command.restoreApplied)
    )
      return;
    command.restorePending = true;
    if (current(owner, ownerTicket)) {
      setRestoreError('');
      setExistingReviewId(undefined);
    }
    try {
      // A confirmed write is never repeated because its subsequent read failed.
      if (command.restoreApplied) {
        await refreshCurrentPost(owner, ownerTicket);
        return;
      }
      if (command.restoreUncertain) {
        const refreshedPost = await refreshCurrentPost(owner, ownerTicket);
        if (
          !current(owner, ownerTicket) ||
          command.episode !== expectedEpisode ||
          !hasRestoreEligibility(refreshedPost)
        )
          return;
      }
      if (!commandReady(owner, ownerTicket) || command.episode !== expectedEpisode) return;
      command.restoreKey ??= crypto.randomUUID();
      const result = await restorePostAction({
        data: { postId: owner.binding.postId, idempotencyKey: command.restoreKey },
        headers: { 'X-CSRF-Token': owner.csrfToken },
      });
      if (!current(owner, ownerTicket) || command.episode !== expectedEpisode) return;
      if (!result.ok) {
        command.restoreUncertain = result.reason === 'unavailable';
        if (result.reason === 'conflict') {
          command.restoreKey = undefined;
          setExistingReviewId(result.existingReviewId);
          setRestoreError(m.thread_post_restore_conflict());
        } else {
          setRestoreError(command.restoreUncertain ? m.thread_post_restore_unknown() : m.thread_post_restore_failure());
        }
        return;
      }
      command.restoreApplied = true;
      command.locallyDeleted = false;
      command.restoreUncertain = false;
      command.restoreKey = undefined;
      if (!current(owner, ownerTicket)) return;
      restorePostFocus.current = true;
      await refreshCurrentPost(owner, ownerTicket);
    } catch {
      if (current(owner, ownerTicket) && command.episode === expectedEpisode) {
        command.restoreUncertain = true;
        setRestoreError(m.thread_post_restore_unknown());
      }
    } finally {
      command.restorePending = false;
      if (current(owner, ownerTicket) && command.episode === expectedEpisode) updateIntent((value) => value + 1);
    }
  }

  async function deletePost() {
    const command = lifetime.intent;
    if (!commandReady() || !ownsPost || command.erasePending) return;
    if (command.eraseApplied && command.restoreApplied && post.availability === 'available') {
      command.episode += 1;
      command.eraseKey = undefined;
      command.eraseApplied = false;
      command.restoreKey = undefined;
      command.restoreApplied = false;
      command.restoreUncertain = false;
      command.locallyDeleted = false;
    } else if (command.eraseApplied) {
      return;
    } else {
      command.episode += 1;
    }
    const episode = command.episode;
    command.erasePending = true;
    command.eraseKey ??= crypto.randomUUID();
    const idempotencyKey = command.eraseKey;
    let result: Awaited<ReturnType<typeof erasePost>>;
    try {
      if (!commandReady() || command.episode !== episode) {
        command.erasePending = false;
        return;
      }
      result = await erasePost({
        data: {
          postId: lifetime.binding.postId,
          idempotencyKey,
          ...(lifetime.binding.target.kind === 'thread' ? { openingThreadId: lifetime.binding.target.id } : {}),
        },
        headers: { 'X-CSRF-Token': lifetime.csrfToken },
      });
    } catch (error) {
      command.erasePending = false;
      if (current() && command.episode === episode) {
        updateIntent((value) => value + 1);
        throw error;
      }
      return;
    }
    command.erasePending = false;
    if (!current() || command.episode !== episode) return;
    if (!result.ok) {
      updateIntent((value) => value + 1);
      throw new Error(postDeleteFailureText(result));
    }
    command.eraseApplied = true;
    command.locallyDeleted = true;
    command.restoreApplied = false;
    command.restoreUncertain = false;
    if (!current()) return;
    if (removedMinHeight === undefined) setRemovedMinHeight(itemElement.current?.getBoundingClientRect().height);
    if (!current()) return;
    setRestoreError('');
    setExistingReviewId(undefined);
    if (!current()) return;
    const refreshed = await refreshCurrentPost(lifetime, ticket);
    if (!current() || command.episode !== episode) return;
    if (!refreshed) {
      // This byte-free placeholder records the applied deletion, not a native expiry or a read grant.
      onChange({
        id: lifetime.binding.postId,
        threadId: lifetime.binding.threadId,
        route: post.route,
        parentId: post.parentId,
        body: null,
        sha256: null,
        availability: 'erased',
        removed: true,
        ...('authorId' in post ? { authorId: post.authorId } : {}),
        ...('revisionId' in post ? { revisionId: post.revisionId } : {}),
      });
    }
    if (!current()) return;
    restoreMenuFocus.current = true;
    updateIntent((value) => value + 1);
    if (lifetime.binding.target.kind === 'thread') onOpeningPostChange(false);
    if (!current()) return;
    undoToast(m.thread_post_deleted_toast(), () => void restoreRemovedPost(lifetime, ticket, episode), {
      undo: m.thread_post_undo(),
    });
  }

  if (post.availability !== 'available') {
    const canRestore =
      post.availability === 'erased' &&
      commandReady() &&
      !intent.restoreApplied &&
      (intent.locallyDeleted || hasRestoreEligibility(post));
    return (
      <RemovedPost
        post={post}
        authors={authors}
        now={now}
        {...(viewerId !== undefined ? { viewerId } : {})}
        anchorId={anchorId}
        itemRef={itemElement}
        menuButton={menuButton}
        {...(removedMinHeight !== undefined ? { minHeight: removedMinHeight } : {})}
        restoreError={feedbackLifetime.current === lifetime ? restoreError : ''}
        existingReviewId={feedbackLifetime.current === lifetime ? existingReviewId : undefined}
        restored={intent.restoreApplied}
        deadlineUnknown={intent.locallyDeleted && !('restorableUntil' in post && post.restorableUntil)}
        {...(feedbackLifetime.current === lifetime && restoreError
          ? { onRefresh: () => void refreshCurrentPost(lifetime, ticket) }
          : {})}
        onCopyLink={copyLink}
        {...(canRestore ? { onRestore: () => void restoreRemovedPost(lifetime, ticket, intent.episode) } : {})}
      >
        <ReplyContext parentId={post.parentId} parents={replyParents} authors={authors} reader={replyParentReader} />
      </RemovedPost>
    );
  }

  return (
    <PostReadingFrame
      anchorId={anchorId}
      itemRef={itemElement}
      byline={
        <Byline
          author={authorId === undefined ? undefined : authors?.[authorId]}
          createdAt={post.createdAt}
          revisedAt={post.revisedAt}
          now={now}
          showAuthor={authors !== null && authorId !== undefined}
          className="min-h-8 min-w-0 flex-1 basis-40"
        />
      }
      details={
        editing ? null : (
          <footer className="mt-3 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p className="mr-auto min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {m.thread_history_licence()}: {post.licence}
            </p>
            <Collapsible className="contents">
              <CollapsibleTrigger
                aria-controls={`revision-details-${post.id}`}
                render={<Button variant="ghost" size="sm" />}
              >
                {m.thread_provenance_heading()}
              </CollapsibleTrigger>
              <CollapsibleContent
                id={`revision-details-${post.id}`}
                keepMounted
                className="order-last min-w-0 basis-full space-y-3 pt-3"
              >
                <RevisionProvenance
                  revision={post}
                  subjects={subjects}
                  currentVote={ownsPost ? (currentVote ?? null) : null}
                  review={review}
                  showLicence={false}
                  publishedCitations={publishedCitationsForPost(composed?.reviewContext, post)}
                  reviewTarget={
                    composed?.reviewContext?.source.postId === post.id &&
                    composed.reviewContext.source.revisionId === post.revisionId
                      ? composed.reviewContext.target
                      : undefined
                  }
                />
                {post.revisionId ? (
                  <a
                    href={exactRevisionHref({ postId: post.id, revisionId: post.revisionId }, getLocale())}
                    className="text-sm underline underline-offset-4"
                  >
                    {m.exact_revision_heading()}
                  </a>
                ) : null}
              </CollapsibleContent>
            </Collapsible>
            {showHistory ? (
              <PostHistory
                postId={post.id}
                readAuthority={historyScope}
                returnOrigin={{
                  pathname: historyOrigin.pathname,
                  search: historyOrigin.search,
                }}
                navigateToExactRevision={(identity, historyReturn) => {
                  void router.navigate(exactRevisionRoute(identity, historyReturn));
                }}
                {...(viewerId ? { viewerId } : {})}
                review={review}
                className="contents"
              />
            ) : null}
          </footer>
        )
      }
      actions={
        <FeedActionBar
          locale={getLocale()}
          {...(signedIn && replyShareHref ? { publicShareHref: replyShareHref } : {})}
          href={actionHref}
          title={m.threads_untitled()}
          signedIn={signedIn}
          overflowPending={!sessionKnown}
          layout="detail"
          origin={{ key: String(lifetime.id), isCurrent: () => current() }}
          reaction={
            reactionsAvailable
              ? {
                  target,
                  counts,
                  value,
                  onMutation,
                  personalReady: personalReady && canReact && reactionViewerAvailable,
                  ...(composed ? { sourceWatermark: composed.reactionsAsOf } : {}),
                  settleWithRead: false,
                  reactionOrigin: { key: String(lifetime.id), reader: viewerId ?? null, isCurrent: () => current() },
                }
              : undefined
          }
          replyCount={replyCount}
          reply={
            target.kind === 'thread'
              ? { href: threadCommentsHref(actionHref), public: true }
              : { onReply, disabled: replyPending || !personalReady, label: m.thread_reply_to_post() }
          }
          overflow={
            editing || titleReadbackCurrent ? (
              <span />
            ) : ownsPost ? (
              <ContentActions
                key={lifetime.id}
                labels={labels}
                onCopyLink={copyLink}
                onDelete={deletePost}
                onEdit={() => {
                  if (!commandReady() || !ownsPost) return;
                  const key = crypto.randomUUID();
                  editOwner.current = { lifetime, ticket, key };
                  setEditSelectionLocked(false);
                  setEditCitations(undefined);
                  setEditKey(key);
                  setEditing(true);
                }}
                ownsContent
                triggerRef={menuButton}
                extraEntries={feedFeedbackEntries(getLocale(), signedIn, returnTo)}
              />
            ) : (
              <PostActions
                target={target}
                {...(post.revisionId ? { revisionId: post.revisionId } : {})}
                {...(replyShareHref ? { canonicalHref: replyShareHref } : {})}
                verification={verification}
                extraEntries={feedFeedbackEntries(getLocale(), signedIn, returnTo)}
              />
            )
          }
        >
          {target.kind === 'thread' && signedIn && !editing ? (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={m.thread_reply_to_post()}
              disabled={replyPending || !personalReady}
              onClick={() => {
                if (current()) onReply();
              }}
            >
              <ReplyIcon aria-hidden className="size-4" />
            </Button>
          ) : null}
          {editing ? null : acceptedAnswerAction}
          {editing ? null : <FavoriteButton postId={post.id} />}
          {editing ? null : <SaveDiscussionPosition postId={post.id} />}
          {acceptedAnswerFeedback ? <div className="basis-full">{acceptedAnswerFeedback}</div> : null}
        </FeedActionBar>
      }
      context={
        <ReplyContext parentId={post.parentId} parents={replyParents} authors={authors} reader={replyParentReader} />
      }
    >
      {editing ? (
        <>
          {review && post.subjectIds.length === 1 && composed?.reviewContext?.source.postId === post.id ? (
            <ReviewRatingSelection
              key={editKey}
              disabled={editSelectionLocked}
              subjectId={post.subjectIds[0]!}
              initialQuestions={
                publishedCitationsForPost(composed?.reviewContext, post)?.flatMap((citation) =>
                  citation.state === 'available' && citation.currentQuestion ? [citation.currentQuestion] : [],
                ) ?? []
              }
              value={editCitations ?? post.voteCitations ?? (post.voteCitation ? [post.voteCitation] : [])}
              onChange={(votes) => {
                const owner = editOwner.current;
                if (!editSelectionLocked && owner?.lifetime.isCommandReady(owner.ticket)) setEditCitations(votes);
              }}
            />
          ) : null}
          <InlinePostEditor
            reviewSelectionKey={editCitations === undefined ? undefined : JSON.stringify(editCitations)}
            onReviewSelectionLock={setEditSelectionLocked}
            initialBody={post.body}
            initialTitle={discussionTitle}
            initialMediaIds={post.mediaIds}
            inspectionAdmission={{
              authority: editOwner.current?.lifetime ?? lifetime,
              current: () => {
                const owner = editOwner.current;
                return !!owner && owner.lifetime.isCurrent(owner.ticket);
              },
            }}
            revisionId={post.revisionId}
            idempotencyKey={editKey}
            containerId={post.threadId}
            onCancel={cancelEdit}
            onSubmit={async ({ body, title, revisionId, idempotencyKey, mediaIds }) => {
              const owner = editOwner.current;
              if (
                !owner ||
                !owner.lifetime.isCommandReady(owner.ticket) ||
                owner.lifetime.binding.postId !== post.id ||
                owner.lifetime.binding.threadId !== post.threadId
              )
                return { ok: false, reason: 'unavailable' };
              const command = {
                postId: owner.lifetime.binding.postId,
                body,
                revisionId,
                idempotencyKey,
                mediaIds: [...mediaIds],
                ...(title === undefined ? {} : { title }),
                ...(discussionTitle === undefined ? {} : { readCurrentDiscussionTitle: true as const }),
                ...(editCitations === undefined ? {} : { voteCitations: editCitations }),
                ...('licence' in post && typeof post.licence === 'string' ? { licence: post.licence } : {}),
              };
              if (!owner.lifetime.isCommandReady(owner.ticket)) return { ok: false, reason: 'unavailable' };
              const result = await revisePost({
                data: command,
                headers: { 'X-CSRF-Token': owner.lifetime.csrfToken },
                fetch: draftFetch(body),
              });
              if (!owner.lifetime.isCurrent(owner.ticket)) return { ok: false, reason: 'unavailable' };
              return result;
            }}
            onSuccess={(updated, title) => {
              const owner = editOwner.current;
              if (!owner || !owner.lifetime.isCurrent(owner.ticket)) return;
              editOwner.current = undefined;
              setEditing(false);
              if (!owner.lifetime.isCurrent(owner.ticket)) return;
              if (title !== undefined) {
                void refreshRevisedTitle(owner.lifetime, owner.ticket);
                return;
              }
              onChange(updated);
              if (owner.lifetime.isCurrent(owner.ticket)) void onMutation();
            }}
          />
        </>
      ) : (
        <>
          {titleReadbackCurrent && titleReadback?.pending === false ? (
            <Button type="button" variant="outline" onClick={() => void refreshRevisedTitle(lifetime, ticket)}>
              {m.thread_post_refresh()}
            </Button>
          ) : null}
          <ThreadPostReadingBody
            post={post}
            pageIndex={pageIndex}
            documentMedia={documentMedia}
            mentions={mentions}
            readerIdentity={lifetime}
            isReaderCurrent={() => current()}
          />
        </>
      )}
    </PostReadingFrame>
  );
}
