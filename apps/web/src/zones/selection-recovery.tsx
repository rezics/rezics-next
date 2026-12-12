import { useLocation, type ErrorComponentProps } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { ClosedErrorPage } from '../shell/closed';
import { RouteState, routeStateControl } from '../shell/route-state';
import { zoneLocationSearch } from './visit';

// An empty query keeps the requested path without identifying a missing Zone or guessing a route.
export function selectionRecovery(selected: boolean) {
  return selected ? (
    <a href="?" data-slot="button" className={cn(buttonVariants({ variant: 'outline' }), routeStateControl)}>
      {m.book_filter_reset_view()}
    </a>
  ) : null;
}

function useSelectionRecovery() {
  return selectionRecovery(useLocation({ select: (location) => !!zoneLocationSearch(location.search).selection }));
}

// Initial reads throw to the router. A continuation instead renders inside ZoneReadBoundary.
export function ZoneRouteNotFound() {
  return <RouteState kind="missing" recovery={useSelectionRecovery()} />;
}

export function ZoneRouteError(props: ErrorComponentProps) {
  return <ClosedErrorPage {...props} genericRecovery={useSelectionRecovery()} />;
}
