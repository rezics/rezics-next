import { createFileRoute, useLocation, useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useMemo } from 'react';
import { bindPrivateReaderRoute, privateReaderRouteCoordinates } from '../../moderation/private-reader-navigation';
import { browserObservation } from '../../reader/lifetime/index';
import { readWithin } from '../../kernel/read-deadline';
import { routeHistoryCoordinates, type HistoryContinuation } from '../../moderation/reporter-history/coordinates';
import { reporterHistoryFocusFor } from '../../moderation/reporter-history/focus';
import { prepareExposure } from '../../kernel/exposure';
import { ReporterHistoryCurrent, ReporterHistoryPage } from '../../moderation/reporter-history/view';
import { reporterHistoryStatusHref } from '../../moderation/reporter-history/navigation';
import { reporterHistoryQuery } from '../../moderation/reporter-history/model';
import { prepareReporterHistoryVisit, readReporterHistory } from '../../moderation/reporter-history/server';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/moderation/reports/')({
  beforeLoad: async (args) => {
    await requireSignedIn(args);
    await prepareExposure(args.context.queryClient);
  },
  validateSearch: reporterHistoryQuery,
  loaderDeps: ({ search }) => ({
    ...(search.cursor === undefined ? {} : { cursor: search.cursor }),
    ...(search.reportId === undefined ? {} : { reportId: search.reportId }),
  }),
  loader: async ({ deps, context, abortController, location }) => {
    const visit = await prepareReporterHistoryVisit(
      context.queryClient,
      deps,
      getLocale(),
      (data, headers) =>
        readWithin(
          (signal) => readReporterHistory({ data, signal, ...(headers ? { headers } : {}) }),
          abortController.signal,
          10_000,
        ),
      abortController.signal,
    );
    return { ...visit, readNavigation: privateReaderRouteCoordinates(location) };
  },
  pendingMs: 0,
  pendingMinMs: 0,
  staleTime: 0,
  shouldReload: true,
  gcTime: 0,
  pendingComponent: () => <ReporterHistoryRecovery state="loading" />,
  head: ({ match }) =>
    pageHead({ title: m.reporter_history_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ReporterHistoryRoute,
  errorComponent: () => <ReporterHistoryRecovery state="unavailable" />,
});

function ReporterHistoryRoute() {
  const initial = Route.useLoaderData();
  const router = useRouter();
  const location = useLocation();
  const focus = reporterHistoryFocusFor(router);
  const { queryClient } = Route.useRouteContext();
  const coordinates = routeHistoryCoordinates(queryClient);
  if (coordinates.bind(router)) {
    router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      if (!coordinates.isRouter(router)) return;
      coordinates.navigating(
        toLocation.pathname,
        toLocation.pathname.replace(/\/$/, '') === '/moderation/reports'
          ? reporterHistoryQuery(toLocation.search)
          : null,
      );
    });
  }
  // Bind clears the previous router's ticket. A first visit can already have a status handoff.
  coordinates.cancelFocus(focus.cancel);
  const navigationKey = location.state.__TSR_key ?? location.href;
  const navigation = useMemo(() => {
    const matches = bindPrivateReaderRoute(router, initial);
    return {
      coordinates,
      request: async (query: Parameters<typeof reporterHistoryQuery>[0], following?: HistoryContinuation) => {
        const operands = reporterHistoryQuery(query);
        focus.request(operands);
        const finish = following ? coordinates.beginContinuation(operands, following) : undefined;
        try {
          if (operands.cursor === initial.query.cursor && operands.reportId === initial.query.reportId) {
            await router.invalidate({ sync: true });
          } else {
            await router.navigate({
              to: '/moderation/reports',
              search: operands,
              resetScroll: false,
              replace: !!following,
            });
          }
        } finally {
          finish?.();
        }
      },
      openStatus: async (reportId: string, cursor?: string) => {
        coordinates.status(reportId);
        focus.requestStatus(reportId);
        await router.navigate({ href: reporterHistoryStatusHref(reportId, cursor, initial.query.reportId) });
      },
      isCurrent: () => matches(router.state.location),
      subscribe: (retire: () => void) => {
        const leave = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
          try {
            const statusId = /^\/moderation\/reports\/([^/]+)$/.exec(toLocation.pathname)?.[1];
            if (statusId) focus.navigatingStatus(statusId);
            else
              focus.navigating(
                toLocation.pathname.replace(/\/$/, '') === '/moderation/reports'
                  ? reporterHistoryQuery(toLocation.search)
                  : null,
              );
          } catch {
            focus.cancel();
          }
          if (!matches(toLocation)) retire();
        });
        const reload = router.subscribe('onBeforeLoad', retire);
        return () => {
          leave();
          reload();
        };
      },
    };
  }, [router, initial, focus, coordinates]);
  return (
    <ReporterHistoryCurrent
      key={`${initial.generation}:${navigationKey}`}
      initial={initial}
      navigation={navigation}
      focus={focus}
      returnId={coordinates.returnedReport() ?? /^report-([a-f0-9-]{36})$/i.exec(location.hash)?.[1]}
    />
  );
}

function ReporterHistoryRecovery({ state }: { state: 'loading' | 'unavailable' }) {
  const query = Route.useSearch();
  const router = useRouter();
  const { queryClient } = Route.useRouteContext();
  const focus = reporterHistoryFocusFor(router);
  useLayoutEffect(() => {
    // A native back/forward or explicit return has no surviving inventory control.
    // Start watching here so a Tab or focus movement during preparation cancels recovery.
    if (focus.pending() || document.activeElement !== document.body) return;
    const locale = getLocale();
    const browser = browserObservation(queryClient);
    const original = browser.getSnapshot();
    focus.activate(document.body, () => {
      const next = browser.getSnapshot();
      return (
        locale === getLocale() &&
        original.state === 'signed-in' &&
        next.state === 'signed-in' &&
        original.observation === next.observation
      );
    });
    focus.request(query);
  }, [focus, queryClient, query]);
  return <ReporterHistoryPage result={{ state }} query={query} onRetry={() => router.invalidate({ sync: true })} />;
}
