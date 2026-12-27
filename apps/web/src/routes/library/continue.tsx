import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useLocation } from '@tanstack/react-router';
import { useOperation, prepareExposure } from '../../kernel/exposure';
import { requireSignedIn } from '../../session/guard';
import { sessionQueryKey } from '../../session/browser-state';
import { ContinueSection, useContinueRefresh, type ContinueWindowAction } from '../../library/continue';
import { readContinueEntries } from '../../library/continue-read';
import { HostedCheckpointBooks } from '../../library/hosted-checkpoint-books';
import { InteractiveReading } from '../../library/interactive-reading';
import { AccountPassageDirectory } from '../../library/passage-directory';
import { hostedBookHref } from '../../books/reader/address';
import { ContentSectionTitleLink } from '@rezics/ui/content-section';
import { SectionHeading } from '../../library/section-heading';
import { continueAddress, continueCursorHref, continueNewestHref } from '../../library/continue-address';
import {
  CONTINUE_WINDOW_QUERY_KEY,
  abandonContinueWindowStage,
  acceptContinueWindow,
  continueWindowOwner,
  continueWindowPrevious,
  continueWindowVisit,
  isContinueSessionQuery,
  retireContinueWindow,
  sameContinueWindowOwner,
  stageContinueWindow,
  type ContinueWindowVisit,
} from '../../library/continue-window-navigation';
import { LibrarySections } from '../../library/workspace/sections';
import { LibraryWorkspace, LibraryWorkspaceBody } from '../../library/workspace/panes';
import { LibraryNavigation } from '../../library/library-nav';
import { useCurrentLibraryNavigation } from '../../library/pins-current';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { PageHeading } from '../../shell/page-heading';

type ContinueLoaderData = {
  address: ReturnType<typeof continueAddress>;
  result: Awaited<ReturnType<typeof readContinueEntries>>;
};

// Keep the producer identity with in-process loader results, outside serialized route data.
const loaderOwners = new WeakMap<ContinueLoaderData, ReturnType<typeof continueWindowOwner>>();

export const Route = createFileRoute('/library/continue')({
  beforeLoad: async (context) => {
    await requireSignedIn(context);
    await prepareExposure(context.context.queryClient);
  },
  validateSearch: (search: Record<string, unknown>) => ({ ...search, cursor: search.cursor }),
  loaderDeps: ({ search }) => ({ cursor: search.cursor }),
  loader: async ({ context, deps }): Promise<ContinueLoaderData> => {
    const owner = continueWindowOwner(context.queryClient, getLocale(), readContinueEntries);
    const data = { address: continueAddress(deps), result: await readContinueEntries({ data: deps }) };
    loaderOwners.set(data, owner);
    return data;
  },
  head: ({ match }) =>
    pageHead({ title: m.library_continue(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ContinuePage,
});

function ContinuePage() {
  const locale = getLocale();
  const progressAvailable = useOperation('progress_session.list');
  const search = Route.useSearch();
  const loaderData = Route.useLoaderData();
  const location = useLocation();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const address = continueAddress({ cursor: search.cursor });
  const currentCursor = address.cursor ?? null;
  const routeState = location.state as { continueWindowVisit?: string } | undefined;
  const visitId = routeState?.continueWindowVisit;
  const subscribeSession = useCallback(
    (notify: () => void) =>
      queryClient.getQueryCache().subscribe((event) => {
        if (isContinueSessionQuery(event.query.queryKey)) notify();
      }),
    [queryClient],
  );
  const readSession = useCallback(() => queryClient.getQueryState(sessionQueryKey), [queryClient]);
  const sessionState = useSyncExternalStore(subscribeSession, readSession, readSession);
  const sessionQuery = queryClient.getQueryCache().find({ queryKey: sessionQueryKey, exact: true });
  const owner = useMemo(
    () => continueWindowOwner(queryClient, locale, readContinueEntries),
    [queryClient, locale, sessionQuery, sessionState?.dataUpdateCount, sessionState?.dataUpdatedAt],
  );

  // Hydrated loader data has no local identity until its first render.
  let loaderOwner = loaderOwners.get(loaderData);
  if (!loaderOwner) {
    loaderOwner = owner;
    loaderOwners.set(loaderData, owner);
  }
  const loaderAddressMatches =
    loaderData.address.cursor === address.cursor && loaderData.address.malformed === address.malformed;
  const loaderOwnerMatches = sameContinueWindowOwner(loaderOwner, owner);
  const savedVisit = queryClient.getQueryData<ContinueWindowVisit>(CONTINUE_WINDOW_QUERY_KEY);
  const savedVisitOwnerChanged =
    savedVisit !== undefined && savedVisit.visitId === visitId && !sameContinueWindowOwner(savedVisit.owner, owner);
  const initial = loaderAddressMatches && loaderOwnerMatches && !savedVisitOwnerChanged ? loaderData.result : undefined;
  const ownerChangedForLoader = !loaderOwnerMatches || savedVisitOwnerChanged;

  const read = useCallback((position?: string) => {
    if (address.malformed) return Promise.resolve({ state: 'unavailable', reason: 'invalid-address' } as const);
    return readContinueEntries({ data: { cursor: position ?? address.cursor } });
  }, [address.cursor, address.malformed]);
  const scope = useMemo(
    () => ({ queryClient, owner, address: `${locale}:${location.searchStr}` }),
    [queryClient, owner, locale, location.searchStr],
  );
  const resume = useContinueRefresh(initial, read, scope);
  useEffect(() => {
    if (ownerChangedForLoader) void resume.refresh();
  }, [ownerChangedForLoader, resume.refresh]);

  const visit = continueWindowVisit(queryClient, visitId, owner);
  const previous = continueWindowPrevious(visit, currentCursor);
  const [navigationRevision, setNavigationRevision] = useState(0);
  const [moving, setMoving] = useState(false);
  const movingRef = useRef(false);
  const mounted = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  void navigationRevision;

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    const saved = queryClient.getQueryData<ContinueWindowVisit>(CONTINUE_WINDOW_QUERY_KEY);
    if (!visitId || (saved && !sameContinueWindowOwner(saved.owner, owner))) {
      if (saved) retireContinueWindow(queryClient);
    }
  }, [queryClient, visitId, owner]);

  useLayoutEffect(() => {
    const retireReplacedOwner = () => {
      const saved = queryClient.getQueryData<ContinueWindowVisit>(CONTINUE_WINDOW_QUERY_KEY);
      if (!saved || sameContinueWindowOwner(saved.owner, continueWindowOwner(queryClient, locale, readContinueEntries)))
        return;
      retireContinueWindow(queryClient);
      movingRef.current = false;
      setMoving(false);
      setNavigationRevision((revision) => revision + 1);
    };
    const unsubscribe = subscribeSession(retireReplacedOwner);
    retireReplacedOwner();
    return unsubscribe;
  }, [queryClient, locale, subscribeSession]);

  useLayoutEffect(() => {
    if (address.malformed) {
      retireContinueWindow(queryClient);
      movingRef.current = false;
      setMoving(false);
      setNavigationRevision((revision) => revision + 1);
      return;
    }
    if (
      resume.result.state === 'unavailable' &&
      (resume.result.reason === 'invalid-address' || resume.result.reason === 'stale-address')
    ) {
      retireContinueWindow(queryClient);
      movingRef.current = false;
      setMoving(false);
      setNavigationRevision((revision) => revision + 1);
      return;
    }
    if (resume.result.state !== 'loaded') return;
    const accepted = acceptContinueWindow(queryClient, {
      visitId,
      owner,
      current: currentCursor,
      loaded: true,
    });
    if (accepted.committed) {
      movingRef.current = false;
      setMoving(false);
      setNavigationRevision((revision) => revision + 1);
      if (accepted.restoreHeadingFocus && document.activeElement === document.body) heading.current?.focus();
      return;
    }
    const currentVisit = continueWindowVisit(queryClient, visitId, owner);
    if (
      currentVisit?.staged &&
      currentCursor !== currentVisit.staged.target &&
      (currentCursor !== currentVisit.staged.from || !movingRef.current)
    ) {
      if (abandonContinueWindowStage(queryClient, visitId)) {
        movingRef.current = false;
        setMoving(false);
        setNavigationRevision((revision) => revision + 1);
      }
    }
  }, [address.malformed, queryClient, visitId, owner, currentCursor, resume.result]);

  const navigateWindow = useCallback(
    async (target: string | null, nextVisitId: string, replaceCurrent: boolean) => {
      await navigate({
        to: '/library/continue',
        search: (current) => {
          if (replaceCurrent) return current;
          const updated = { ...current };
          if (target === null) delete updated.cursor;
          else updated.cursor = target;
          return updated;
        },
        hash: location.hash.replace(/^#/, ''),
        state: (current) => ({ ...current, continueWindowVisit: nextVisitId }),
        replace: replaceCurrent,
      });
    },
    [navigate, location.hash],
  );

  const actions = useMemo<ContinueWindowAction[]>(() => {
    if (resume.result.state !== 'loaded' || address.malformed) return [];
    const options = { locale: locale as Locale };
    const actions: ContinueWindowAction[] = [];
    const href = (target: string | null) => continueCursorHref(locale, location.searchStr, location.hash, target);
    if (previous)
      actions.push({
        direction: 'previous',
        target: previous.target,
        href: href(previous.target),
        label: m.library_continue_previous_window({}, options),
      });
    if (currentCursor !== null)
      actions.push({
        direction: 'first',
        target: null,
        href: href(null),
        label: m.library_continue_first_window({}, options),
      });
    if (resume.result.next !== null)
      actions.push({
        direction: 'next',
        target: resume.result.next,
        href: href(resume.result.next),
        label: m.library_next_page({}, options),
      });
    return actions;
  }, [resume.result, address.malformed, locale, location.searchStr, location.hash, previous, currentCursor]);

  const moveWindow = useCallback(
    (action: ContinueWindowAction, restoreHeadingFocus: boolean) => {
      if (movingRef.current || visit?.staged || resume.result.state !== 'loaded' || address.malformed) return;
      const nextVisitId = visitId ?? crypto.randomUUID();
      movingRef.current = true;
      setMoving(true);
      if (
        !stageContinueWindow(queryClient, {
          visitId: nextVisitId,
          owner,
          current: currentCursor,
          target: action.target,
          direction: action.direction,
          restoreHeadingFocus,
        })
      ) {
        movingRef.current = false;
        setMoving(false);
        return;
      }
      setNavigationRevision((revision) => revision + 1);
      const run = async () => {
        // The router can suspend this page while its destination loader is pending.
        const stopWatching = subscribeSession(() => {
          if (
            continueWindowVisit(queryClient, nextVisitId, owner) &&
            !sameContinueWindowOwner(owner, continueWindowOwner(queryClient, locale, readContinueEntries))
          )
            retireContinueWindow(queryClient);
        });
        try {
          if (!visitId) await navigateWindow(currentCursor, nextVisitId, true);
          if (continueWindowVisit(queryClient, nextVisitId, owner))
            await navigateWindow(action.target, nextVisitId, false);
        } finally {
          stopWatching();
          movingRef.current = false;
          if (mounted.current) setMoving(false);
        }
      };
      void run();
    },
    [
      visit?.staged,
      resume.result,
      address.malformed,
      visitId,
      queryClient,
      owner,
      currentCursor,
      navigateWindow,
      subscribeSession,
      locale,
    ],
  );

  const navigationAddress = `${locale}:${location.searchStr}`;
  const navigation = useCurrentLibraryNavigation(locale, 8, navigationAddress);
  return (
    <LibraryWorkspace>
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5">
      <header className="flex min-w-0 items-center gap-2 border-b">
        <LibraryNavigation besideTitle
          current="continue"
          currentHref={continueCursorHref(locale, location.searchStr, location.hash, currentCursor)}
          locale={locale}
          pins={navigation.data?.pins ?? { state: 'closed' }}
          collections={navigation.data?.collections ?? []}
          collectionsState={navigation.data?.collectionsState ?? (navigation.isError ? 'unavailable' : 'preparing')}
        />
        <LibrarySections active="shelf" locale={locale} />
      </header>
      <LibraryWorkspaceBody>
      <PageHeading
          ref={heading}
          tabIndex={-1}
          className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {m.library_continue()}
        </PageHeading>
      {progressAvailable && (
        <AccountPassageDirectory locale={locale} linked={location.hash.replace(/^#/, '') === 'account-bookmarks'} />
      )}
      <HostedCheckpointBooks locale={locale} bookHref={hostedBookHref} />
      <InteractiveReading locale={locale} />
      <div className="border-t pt-4">
        {progressAvailable ? (
          <ContentSectionTitleLink
            className="text-2xl leading-snug font-semibold tracking-tight"
            href={`/${locale}/library/progress`}
          >
            {m.library_progress_index_list_heading()}
          </ContentSectionTitleLink>
        ) : (
          <SectionHeading>{m.library_state_in_progress()}</SectionHeading>
        )}
      </div>
      <ContinueSection
        destination
        newestHref={continueNewestHref(locale, location.searchStr, location.hash)}
        state={resume.result}
        locale={locale}
        onRetry={() => void resume.refresh()}
        busy={resume.busy}
        windowActions={actions}
        windowBusy={moving || !!visit?.staged}
        onWindowNavigate={moveWindow}
        onNewest={() => {
          retireContinueWindow(queryClient);
          movingRef.current = false;
          setMoving(false);
        }}
      />
      </LibraryWorkspaceBody>
    </div>
    </LibraryWorkspace>
  );
}
