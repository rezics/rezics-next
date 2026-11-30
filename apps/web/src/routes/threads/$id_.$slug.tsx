import '#dev-route-styles/threads/post-reading.css';
import { ThreadReadingHeader, ThreadReadingPost } from '../../threads/thread-reading-parts';
import { CommunityRouteNotFound, readCommunityRoute } from '../../community/protected-route';
import { SignInPrompt } from '../../threads/write-prompts';
import { Button } from '@rezics/ui/shadcn/button';
import { cachedBrowserSession } from '../../session/browser-state';
import { useSession } from '../../session/query';
import { createFileRoute, redirect, useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { m } from '../../paraglide/messages.js';
import { deLocalizeUrl, getLocale } from '../../paraglide/runtime.js';
import { threadPageQuery, threadPersonalQuery } from '../../threads/thread-queries';
import {
  rememberThreadSlug,
  rememberedThreadSlug,
  sameThreadSlug,
  slugMatches,
  threadLocation,
  threadSearch,
  threadTitle,
} from '../../threads/thread-href';
import { ThreadReading, type ThreadReadingPage } from '../../threads/thread-reading';
import { DiscussionPositionProvider } from '../../threads/thread-reading-position';
import { threadPageViewerMatches } from '../../threads/thread-page-advice';
import { ClosedErrorPage } from '../../shell/closed';
import { isThreadPageCursorError } from '../../threads/thread-page-errors';
import { ThreadPageError } from '../../threads/thread-page-error';
import { ThreadWatch } from '../../threads/thread-watch';
import { AuthoringDepartureProvider } from '../../threads/authoring-departure';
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
          page.thread.availability === 'available' &&
          page.thread.firstPost.availability === 'available',
      };
    });
  },
  head: async ({ loaderData }) =>
    loaderData?.callerAdmission.identity.credentialMode === 'anonymous'
      ? (await import('../../threads/thread-head')).threadPageHead(loaderData)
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
  const { cursor, post, boardReturn } = search;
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

  async function refreshThreadPage(recovery = false) {
    if (!recovery && (!isCallbackCurrent() || !caller || !callbackTicket)) throw new ThreadPageCallerRetired();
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
      continuation = recovery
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
    const sourceSession = recovery ? nextCaller.admission.session : currentTicket!.session;
    const boundaryPeers = recovery ? [] : [nextCaller];
    const current = () =>
      routeIsCurrent() &&
      continuation.isCurrent() &&
      nextCaller.isRefreshContinuationCurrent({ session: sourceSession });
    nextCaller.setRefreshGuard(() => routeIsCurrent() && (recovery || continuation.isCurrent()));
    try {
      if (recovery && !routeIsCurrent()) throw new ThreadPageCallerRetired();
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
      continuation.handoffQueryAuthority(!recovery);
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
        undefined,
        boardReturn,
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
      const currentLocation = deLocalizeUrl(new URL(location.pathname + location.search, window.location.origin));
      if (destinationLocation.pathname !== currentLocation.pathname) {
        operation.navigationPath = destinationLocation.pathname;
        await router.navigate({
          to: `${destinationLocation.pathname}${destinationLocation.search}${destinationLocation.hash}`,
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
          onPageRefresh={refreshThreadPage}
          onPostIdsChange={setPostIds}
        />
      </DiscussionPositionProvider>
    </AuthoringDepartureProvider>
  );
}
