import { needsSessionRead, type SessionReread } from '../shell/session-reread';
import { CurrentReadingHead, CurrentReadingOutlet } from '../shell/current-reading';
import { NavigationLoadingFeedback } from '../shell/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { LoadingFeedbackProvider } from '@rezics/ui/loading-feedback';
import { LocaleProvider } from '@rezics/ui/locale';
import { createRootRouteWithContext, isNotFound, Scripts, useRouter, useRouterState } from '@tanstack/react-router';
import type { BuyerHistoryVisit } from '../checkout/buyer-history-visit';
import type { QueryClient } from '@tanstack/react-query';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequest, getResponseStatus, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server';
import { useCallback, useSyncExternalStore, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { env } from 'cloudflare:workers';
import { PreferencesScript } from '../shell/preferences-script';
import { nativeSearchComposition, retireNativeSearchComposition } from '../search/header-search/native-entry';
import { getLocale } from '../paraglide/runtime.js';
import { AppShell } from '../shell/app-shell';
import { NotFoundPage } from '../shell/route-state';
import { ClosedErrorPage, ClosedPage } from '../shell/closed.tsx';
import { errorPageHead, moduleLoadFailure, routeFailure } from '../shell/error-state';
import { isPlatformClosedError } from '../kernel/platform-closed.ts';
import { anonymousReadMode, type ReadCredentialMode } from '../reader/lifetime/contract.ts';
import { PresenceProvider } from '../presence';
import { browserObservation, ReaderNavigationContext, useReaderNavigationHost, useSession } from '../session';
import { pageHead, pageLinks, type PagePaths } from '../shell/head.ts';
import { validatePublicOrigin } from '../shell/origin.ts';
import '../styles.css';
import { Exposure, prepareExposure, useOperation } from '../kernel/exposure';
import type { SubjectPurchaseRegions } from '../features/pages/subject-slots';
import { watchDocumentSession } from '../session/query';
import { isSignedInPath } from '../session/guard';
import { m } from '../paraglide/messages.js';
import { ExternalSubjectChannels } from '../checkout/external-subject-channels';
import { subjectPurchaseRegions } from './-subject-purchase';
import { LocaleNavigationProvider } from '../shell/locale-navigation/provider';
import { LibraryApplicationBoundary } from '../session/library-application';
import { PageVisitBinding } from '../subject/page-visit-binding';
import { RecentSearchBinding } from '../session/recent-search-binding';
import { RecordDefaultsProvider } from '../library/record-audience';
import { OwnVotesReturnProvider } from '../ratings/own-votes/return';
import { InboxAmbientProvider } from '../inbox/adapters/ambient-view.tsx';
import { SettingsAmbientProvider } from '../settings/adapters/ambient-view.tsx';
import { createPerformanceAmbient } from '../session/performance-ambient';

import { VideoPlaybackProvider } from '../video/session';
import { MusicDockProvider } from '../music/dock';

const noReader = () => undefined;
const performanceAmbient = createPerformanceAmbient();

const preserveErrorResponse = createIsomorphicFn()
  .server((matches: Parameters<typeof routeFailure>[0]) => {
    const failure = routeFailure(matches, getResponseStatus());
    if (!failure) return;
    setResponseStatus(failure.status);
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('x-robots-tag', 'noindex');
    if (failure.retryAfter) setResponseHeader('retry-after', failure.retryAfter);
  })
  .client(() => undefined);
const publicOrigin = createIsomorphicFn()
  .server(() => validatePublicOrigin((env as typeof env & { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN, getRequest().url))
  .client(() =>
    validatePublicOrigin(
      new URL(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? window.location.origin).origin,
    ),
  );
export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
  credentialMode: ReadCredentialMode;
  buyerHistory?: BuyerHistoryVisit;
}>()({
  pendingMs: 0,
  pendingMinMs: 0,
  beforeLoad: ({ context, location }) =>
    isSignedInPath(location.pathname) ? undefined : prepareExposure(context.queryClient),
  head: ({ matches }) => {
    const locale = getLocale();
    const last = matches.at(-1);
    const data = last?.loaderData as { paths?: PagePaths } | undefined;
    const path = last?.pathname ?? '/';
    const origin = publicOrigin();
    const failure = routeFailure(matches);
    preserveErrorResponse(matches);
    const missing = failure?.missing;
    const hiddenAgentHandle = missing && /^\/(?:[^/]+\/)?@[^/]+(?:\/[^/]+)?$/.test(path);
    const safePath = hiddenAgentHandle ? '/' : path;
    const context = {
      origin,
      locale,
      path: safePath,
      ...(data?.paths && !hiddenAgentHandle ? { paths: data.paths } : {}),
    };
    const head = failure ? errorPageHead(context) : pageHead({}, context);
    return {
      meta: [{ charSet: 'utf-8' }, { name: 'viewport', content: 'width=device-width, initial-scale=1' }, ...head.meta],
      links: pageLinks(origin, locale, safePath, failure || hiddenAgentHandle ? undefined : data?.paths),
    };
  },
  shellComponent: Root,
  component: RootRoutes,
  notFoundComponent: NotFoundPage,
  errorComponent: ClosedErrorPage,
});

function RootRoutes() {
  return (
    <PageVisitBinding>
      <OwnVotesReturnProvider>
        <RecordDefaultsProvider>
          <MusicDockProvider>
            <CurrentReadingOutlet />
          </MusicDockProvider>
        </RecordDefaultsProvider>
      </OwnVotesReturnProvider>
    </PageVisitBinding>
  );
}

// This listener precedes the module entry and survives a failed import of client.tsx itself.
// Only an observed module failure exposes recovery; a pending operation has no deadline.
const clientLoadRecovery = String.raw`(() => {
  const failed = () => {
    if (document.documentElement.hasAttribute('data-hydrated')) return;
    document.documentElement.dataset.clientLoadFailed = '';
  };
  // Reload the browser's current address.
  document.querySelector('[data-client-load-recovery] button')?.addEventListener('click', () => location.reload());
  const importFailed = (message) => ${moduleLoadFailure}.test(message);
  window.addEventListener('error', (event) => {
    if ((event.target instanceof HTMLScriptElement && event.target.type === 'module') || importFailed(event.message)) failed();
  }, true);
  window.addEventListener('unhandledrejection', (event) => {
    if (importFailed(event.reason?.message ?? event.reason)) failed();
  });
})();
${nativeSearchComposition}`;

// Consult the existing viewer observation only where the page actually mounts a region.
// The private region also retains the slot's signed-in session boundary.
const siteSubjectRegions = {
  publicRegion: function SiteSubjectOffers(props) {
    return useOperation('subject_offers.list') ? (
      <subjectPurchaseRegions.publicRegion {...props} />
    ) : (
      <ExternalSubjectChannels locale={props.locale} channels={props.channels} />
    );
  },
  privateRegion: (props) => (
    <Exposure operation="entitlement.list">
      <subjectPurchaseRegions.privateRegion {...props} />
    </Exposure>
  ),
} satisfies SubjectPurchaseRegions;

/** The site shell and its application providers, also used by the Storybook route canvas. */
export function ApplicationShell({ children }: { children: ReactNode }) {
  const readerNavigation = useReaderNavigationHost();
  return (
    <LoadingFeedbackProvider label={m.route_loading_page()}>
      <NavigationLoadingFeedback />
      <LibraryApplicationBoundary>
        <ReaderNavigationContext value={readerNavigation}>
          <SettingsAmbientProvider ambient={performanceAmbient.settings}>
            <InboxAmbientProvider ambient={performanceAmbient.inbox}>
              <LocaleNavigationProvider>
                <RecentSearchBinding>
                  <VideoPlaybackProvider>
                    <AppShell subjectPurchase={siteSubjectRegions}>{children}</AppShell>
                  </VideoPlaybackProvider>
                </RecentSearchBinding>
              </LocaleNavigationProvider>
            </InboxAmbientProvider>
          </SettingsAmbientProvider>
        </ReaderNavigationContext>
      </LibraryApplicationBoundary>
    </LoadingFeedbackProvider>
  );
}

export function Root({ children }: { children: ReactNode }) {
  const router = useRouter();
  useLayoutEffect(() => router.options.context.buyerHistory?.mount(router), [router]);
  const { queryClient } = router.options.context;
  useEffect(() => watchDocumentSession(queryClient), [queryClient]);
  const nonce = router.options.ssr?.nonce;
  const locale = getLocale();
  router.options.context.buyerHistory?.observeLocale(locale);
  const options = { locale };
  const { state: session, subject: reader, csrfToken } = useSession();
  const observer = browserObservation(queryClient);
  const identity = useSyncExternalStore(observer.subscribe, observer.getSnapshot, noReader);
  const current = useCallback(
    () => identity?.state === 'signed-in' && observer.getSnapshot() === identity,
    [observer, identity],
  );
  const platformClosed = useRouterState({
    select: (state) => state.matches.some((match) => match.status === 'error' && isPlatformClosedError(match.error)),
  });
  useEffect(() => {
    if (session !== 'signed-in' || !reader || platformClosed) return;
    const lifetime = new AbortController();
    void import('../account-sync/dispatcher')
      .then(({ watchAccount }) => {
        if (!lifetime.signal.aborted) watchAccount(reader, lifetime.signal);
      })
      .catch(() => {
        /* Individual editors still sync while the account summary is unavailable. */
      });
    return () => lifetime.abort();
  }, [session, reader, platformClosed]);
  const rereadPage = useRouterState({
    select: (state) =>
      (state.matches.length === 1 && state.matches[0]?.status !== 'error') ||
      state.matches.some((entry) => {
        const match = entry as unknown as {
          status: string;
          error?: unknown;
          _notFound?: boolean;
          routeId?: string;
          loaderData?: unknown;
          staticData?: { sessionReread?: SessionReread };
        };
        const route = match.routeId
          ? (
              router.routesById as unknown as Record<
                string,
                { options?: { staticData?: { sessionReread?: SessionReread } } }
              >
            )[match.routeId]
          : undefined;
        return (
          needsSessionRead(
            match.staticData?.sessionReread ?? route?.options?.staticData?.sessionReread,
            match.status === 'success' ? match.loaderData : undefined,
            reader,
          ) ||
          match._notFound === true ||
          match.status === 'notFound' ||
          isNotFound(match.error) ||
          (match.status === 'error' && isPlatformClosedError(match.error))
        );
      }),
  });
  const credentialMode = useRef<ReadCredentialMode>(anonymousReadMode);
  useEffect(() => {
    if (session !== 'signed-in' || !rereadPage || credentialMode.current === 'session') return;
    credentialMode.current = 'session';
    router.update({ context: { ...router.options.context, credentialMode: 'session' } });
    void router.invalidate();
  }, [router, session, rereadPage]);
  useLayoutEffect(() => {
    document.documentElement.dataset.hydrated = '';
    retireNativeSearchComposition();
  }, []);
  return (
    <html
      lang={locale}
      dir={/^(ar|ckb|dv|fa|he|ku|ps|sd|ug|ur|yi)(?:-|$)/i.test(locale) ? 'rtl' : 'ltr'}
      suppressHydrationWarning
    >
      <head>
        {nonce ? <meta property="csp-nonce" content={nonce} /> : null}
        <PreferencesScript />
        <CurrentReadingHead />
      </head>
      <body>
        <div
          data-client-load-recovery
          role="alert"
          className="border-b border-border bg-background p-4 text-foreground"
        >
          <p>{m.shell_client_unavailable({}, options)}</p>
          <Button type="button" variant="outline" className="ui-control mt-2">
            {m.shell_client_reload({}, options)}
          </Button>
        </div>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: clientLoadRecovery }} />
        <LocaleProvider locale={locale}>
          <PresenceProvider
            subject={
              !platformClosed && identity?.state === 'signed-in' && reader && identity.observation.subject === reader
                ? reader
                : null
            }
            csrfToken={csrfToken}
            current={current}
          >
            <ApplicationShell>{platformClosed ? <ClosedPage /> : children}</ApplicationShell>
          </PresenceProvider>
        </LocaleProvider>
        <Scripts />
      </body>
    </html>
  );
}
