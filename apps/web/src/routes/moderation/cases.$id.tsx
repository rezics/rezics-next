import { createFileRoute, notFound, useRouter } from '@tanstack/react-router';
import { useContext, useMemo } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { localizeHref } from '../../paraglide/runtime.js';
import { bindPrivateReaderRoute, privateReaderRouteCoordinates } from '../../moderation/private-reader-navigation';
import { loadModerationReports, prepareModerationReportRead } from '../../moderation/reports-read';
import type { PrivateReaderNavigation } from '../../moderation/private-reader-lifetime';
import { WorkbenchCasePage, WorkbenchCaseStatus } from '../../moderation/workbench-case';
import {
  parseWorkbenchCaseSearch,
  workbenchCaseHref,
  workbenchCaseQueueHref,
  workbenchCaseInput,
  workbenchCaseSearchParams,
} from '../../moderation/workbench-case/read-model';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { workbenchQueueWindowHistory } from '../../moderation/workbench-queue/window-history';

function requireCaseSearch(search: Record<string, unknown>) {
  const parsed = parseWorkbenchCaseSearch(search);
  if (!parsed) throw notFound();
  return parsed;
}

export const Route = createFileRoute('/moderation/cases/$id')({
  beforeLoad: requireSignedIn,
  // Navigations serialize validated search again. Keep the address primitives in route search.
  validateSearch: (search: Record<string, unknown>) =>
    Object.fromEntries(workbenchCaseSearchParams(requireCaseSearch(search))),
  pendingMs: 0,
  pendingMinMs: 0,
  staleTime: 0,
  gcTime: 0,
  loaderDeps: ({ search }) => requireCaseSearch(search),
  loader: async ({ params, deps, context, abortController, location }) => {
    if (!params.id || params.id.length > 128) throw notFound();
    const input = workbenchCaseInput(deps, params.id);
    const page = await prepareModerationReportRead(
      context.queryClient,
      input,
      (data) => loadModerationReports({ data }),
      abortController.signal,
    );
    return { ...page, readNavigation: privateReaderRouteCoordinates(location) };
  },
  head: ({ match }) =>
    pageHead({ title: m.moderation_reports_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  pendingComponent: WorkbenchCasePending,
  errorComponent: WorkbenchCaseError,
  component: WorkbenchCaseRoute,
});

function WorkbenchCaseRoute() {
  const page = Route.useLoaderData();
  const { id } = Route.useParams();
  const search = Route.useLoaderDeps();
  const router = useRouter();
  const client = useContext(QueryClientContext);
  const windowHistory = client ? workbenchQueueWindowHistory(client) : undefined;
  const visitId = useMemo(() => crypto.randomUUID(), [page.readNavigation.key]);
  const navigation = useMemo<PrivateReaderNavigation & { visitId: string }>(() => {
    const matches = bindPrivateReaderRoute(router, page);
    return {
      visitId,
      isCurrent: () => matches(router.state.location),
      subscribe: (retire) => {
        const leave = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
          if (!matches(toLocation)) {
            windowHistory?.navigate(
              visitId,
              { pathname: toLocation.pathname, search: toLocation.search as Record<string, unknown> },
              search,
              page,
            );
            retire();
          }
        });
        const reload = router.subscribe('onBeforeLoad', retire);
        return () => {
          leave();
          reload();
        };
      },
    };
  }, [router, page, search, visitId, windowHistory]);
  const input = workbenchCaseInput(search, id);
  return (
    <WorkbenchCasePage
      key={page.generation}
      page={page}
      reportId={id}
      input={input}
      search={search}
      navigation={navigation}
      onReturnQueue={(href) => void router.navigate({ href })}
      onRefresh={() => router.invalidate({ sync: true })}
      onRetry={() => void router.invalidate({ sync: true })}
      onRestart={() => {
        const { cursor: _cursor, ...rest } = search;
        void router.navigate({ href: localizeHref(workbenchCaseHref(id, rest)) });
      }}
    />
  );
}

function WorkbenchCasePending() {
  const search = Route.useSearch();
  const parsed = parseWorkbenchCaseSearch(search);
  const queueHref = localizeHref(parsed ? workbenchCaseQueueHref(parsed) : '/moderation/workbench');
  return <WorkbenchCaseStatus state="loading" queueHref={queueHref} />;
}

function WorkbenchCaseError() {
  const router = useRouter();
  const search = Route.useSearch();
  const parsed = parseWorkbenchCaseSearch(search);
  const queueHref = localizeHref(parsed ? workbenchCaseQueueHref(parsed) : '/moderation/workbench');
  return (
    <WorkbenchCaseStatus state="error" queueHref={queueHref} onRetry={() => void router.invalidate({ sync: true })} />
  );
}
