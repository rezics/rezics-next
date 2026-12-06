import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useRouter, useRouterState } from '@tanstack/react-router';

function RouteLoadingFeedback() {
  const pending = useRouterState({
    select: ({ isLoading, location, resolvedLocation }) =>
      isLoading && !!resolvedLocation && location.href !== resolvedLocation.href,
  });
  useLoadingFeedback(pending);
  return null;
}

export function NavigationLoadingFeedback() {
  const router = useRouter({ warn: false });
  return router ? <RouteLoadingFeedback /> : null;
}
