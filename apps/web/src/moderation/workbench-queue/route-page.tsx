import { useContext, useMemo } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { openCaseVisit } from '../case-visit';
import { privateReaderSessionSource } from '../private-reader-lifetime';
import { bindPrivateReaderRoute, type PrivateReaderRouteRead } from '../private-reader-navigation';
import { workbenchHistoryWindows } from '../workbench-history/window-history';
import { WorkbenchPage } from './page';
import type { WorkbenchRead } from './read';
import { workbenchQueueHref, type WorkbenchSearch } from './scope';
import { workbenchQueueWindowHistory } from './window-history';

export function WorkbenchRoutePage({
  page,
  search,
}: {
  page: WorkbenchRead & PrivateReaderRouteRead;
  search: WorkbenchSearch;
}) {
  const router = useRouter();
  const client = useContext(QueryClientContext);
  const windowHistory = client ? workbenchQueueWindowHistory(client) : undefined;
  const visitId = useMemo(() => crypto.randomUUID(), [page.readNavigation.key]);
  const navigation = useMemo(() => {
    const matches = bindPrivateReaderRoute(router, page);
    let reloading = false;
    return {
      visitId,
      isReloading: () => reloading,
      reload: async () => {
        reloading = true;
        try {
          await router.invalidate({ sync: true });
        } finally {
          reloading = false;
        }
      },
      isCurrent: () => getLocale() === page.locale && matches(router.state.location),
      subscribe: (retire: () => void) => {
        const leave = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
          if (!matches(toLocation)) {
            if (client)
              workbenchHistoryWindows(client).navigate(
                visitId,
                { pathname: toLocation.pathname, search: toLocation.search as Record<string, unknown> },
                search,
                page,
              );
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
  }, [client, router, page, search, visitId, windowHistory]);
  const onSearch = (next: WorkbenchSearch) => void router.navigate({ href: localizeHref(workbenchQueueHref(next)) });
  return (
    <WorkbenchPage
      key={`${page.generation}:${page.readNavigation.key}`}
      page={page}
      search={search}
      navigation={navigation}
      onSearch={onSearch}
      onOpenCase={(_item, href) => {
        if (search.scope !== 'catalogue' || !client) return void router.navigate({ href });
        const source = privateReaderSessionSource(client);
        const revision = source.snapshot();
        openCaseVisit(router, href, m.moderation_workbench_history_return, () => source.snapshot() === revision);
      }}
      onRetry={() => void navigation.reload()}
      onRefresh={navigation.reload}
    />
  );
}
