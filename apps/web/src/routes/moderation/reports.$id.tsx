import { useMemo } from 'react';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { loadReporterStatusRoute } from '../../moderation/reporter-status-route-loader';
import { bindPrivateReaderRoute } from '../../moderation/private-reader-navigation';
import { routeHistoryCoordinates } from '../../moderation/reporter-history/coordinates';
import { reporterHistoryFocusFor } from '../../moderation/reporter-history/focus';
import { reporterHistoryQuery } from '../../moderation/reporter-history/model';
import { reporterHistoryReturnHref, reporterHistoryStatusSearch } from '../../moderation/reporter-history/navigation';
import { ReporterStatusCurrent, ReporterStatusPage } from '../../moderation/reporter-status-view';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/moderation/reports/$id')({
  beforeLoad: requireSignedIn,
  validateSearch: reporterHistoryStatusSearch,
  shouldReload: true,
  loader: loadReporterStatusRoute,
  pendingMs: 0,
  pendingMinMs: 0,
  staleTime: 0,
  gcTime: 0,
  pendingComponent: () => <ReporterStatusRecovery state="loading" />,
  head: ({ match }) =>
    pageHead({ title: m.reporter_status_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ReporterStatusRoute,
  errorComponent: () => <ReporterStatusRecovery state="concealed" />,
});

function ReporterStatusRoute() {
  const initial = Route.useLoaderData();
  const { queryClient } = Route.useRouteContext();
  const search = Route.useSearch();
  const router = useRouter();
  const focus = reporterHistoryFocusFor(router);
  const navigation = useMemo(() => {
    const matches = bindPrivateReaderRoute(router, initial);
    return {
      isCurrent: () => matches(router.state.location),
      subscribe: (retire: () => void) => {
        const leave = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
          try {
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
        // An explicit route reload replaces the read generation even at the same URL.
        const reload = router.subscribe('onBeforeLoad', retire);
        return () => {
          leave();
          reload();
        };
      },
    };
  }, [router, initial, focus]);
  return (
    <ReporterStatusCurrent
      key={initial.generation}
      initial={initial}
      navigation={navigation}
      focus={focus}
      historyReturn={(loadedReportId) => {
        // Receipt and Inbox links have no history page. Only a live own read supplies their selection.
        const selection =
          initial.direct && loadedReportId
            ? { historyReportId: loadedReportId, historySelection: loadedReportId }
            : search;
        const returnPath = reporterHistoryReturnHref(selection, initial.id) ?? '/moderation/reports';
        return {
          returnHref: localizeHref(returnPath),
          ...(initial.direct ? { returnLabel: m.reporter_history_heading() } : {}),
          onReturn: async () => {
            const query = reporterHistoryQuery(
              Object.fromEntries(new URL(returnPath, 'https://local.invalid').searchParams),
            );
            if (initial.direct && query.reportId) {
              const coordinates = routeHistoryCoordinates(queryClient);
              if (coordinates.isRouter(router)) coordinates.stage(query, 'selection');
            }
            focus.request(query);
            await router.navigate({ href: returnPath, resetScroll: initial.direct });
          },
        };
      }}
    />
  );
}

function ReporterStatusRecovery({ state }: { state: 'loading' | 'concealed' }) {
  const search = Route.useSearch();
  const { id } = Route.useParams();
  const returnPath = reporterHistoryReturnHref(search, id) ?? '/moderation/reports';
  const router = useRouter();
  return (
    <ReporterStatusPage
      state={state}
      returnHref={localizeHref(returnPath)}
      onReturn={() => router.navigate({ href: returnPath })}
    />
  );
}
