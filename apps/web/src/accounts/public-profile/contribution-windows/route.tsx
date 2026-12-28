import { useEffect, createContext, useContext, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { cancelContributionWindowFocus } from './state';

export type ContributionWindowRoute = {
  pathname: string;
  search: string;
  hash: string;
  retry: () => void;
  activitySearch?: boolean;
};

const ContributionWindowRouteContext = createContext<ContributionWindowRoute | null>(null);

export function ContributionWindowRouteScope({
  route,
  children,
}: {
  route: ContributionWindowRoute | null;
  children: ReactNode;
}) {
  const router = useRouter({ warn: false });
  useEffect(() => {
    if (!route || !router) return;
    return router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      if (toLocation.pathname !== route.pathname) cancelContributionWindowFocus();
    });
  }, [route?.pathname, router]);

  // The route matches a delocalized path. Only borrow the raw address from the same history entry.
  const location = router?.state.location;
  const entry = router?.history.location;
  const current =
    route &&
    location &&
    entry &&
    route.pathname === location.pathname &&
    location.state.__TSR_key === entry.state.__TSR_key
      ? { ...route, pathname: entry.pathname, search: entry.search, hash: entry.hash }
      : route;
  return <ContributionWindowRouteContext.Provider value={current}>{children}</ContributionWindowRouteContext.Provider>;
}

export function useContributionWindowRoute(): ContributionWindowRoute | null {
  return useContext(ContributionWindowRouteContext);
}
