import type { SessionReread } from './session-reread';
import { QueryClientContext } from '@tanstack/react-query';
import { useRouter, useRouterState, type AnyRouter } from '@tanstack/react-router';
import { createContext, useCallback, useContext, useState, useSyncExternalStore } from 'react';
import { normalizeSessionObservation, sessionStateSnapshot, subscribeBrowserSession } from '../session/browser-state';

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    publicCache?: boolean;
    sessionReread?: SessionReread;
    /** Search fields that select a window without changing the admitted resource. */
    readingWindowSearch?: RegExp;
    /** A mounted reader may have already admitted the exact destination of a pending turn. */
    continuingReading?: (router: AnyRouter, href: string) => boolean;
  }
}

export const ReadingUpdateContext = createContext(false);

const reviewPath = /^\/(?:[^/]+\/)?subjects\/[^/]+\/[^/]+\/reviews$/;
export const bookReviewWindowSearch = /^(q|reviewTagId|ratingQuestionId|stars|node|cursor)$/;

function scopeSearch(url: URL, windowFields: RegExp | undefined) {
  const search = new URLSearchParams();
  for (const [key, value] of url.searchParams) {
    if (!windowFields?.test(key)) search.append(key, value);
  }
  search.sort();
  return search.toString();
}

/** Keep the committed loader result only while the requested reading has the same scope. */
function withinReadingScope(state: AnyRouter['state']) {
  if (!state.resolvedLocation || state.matches.length < 2) return false;
  if (state.matches.some((match) => match.status !== 'success' || match._notFound)) return false;
  const reading = state.matches.at(-1)!;
  const from = new URL(state.resolvedLocation.publicHref, 'https://rezics.invalid');
  const to = new URL(state.location.publicHref, from);
  if (from.origin !== to.origin) return false;

  if (from.pathname === to.pathname) {
    const fields = reading.staticData?.readingWindowSearch;
    return scopeSearch(from, fields) === scopeSearch(to, fields);
  }

  // The Book overview's review controls enter the Reviews view within the same reading.
  const data = reading.loaderData;
  return (
    reviewPath.test(to.pathname) &&
    from.pathname === to.pathname.slice(0, -'/reviews'.length) &&
    !from.searchParams.has('realm') &&
    !from.searchParams.has('board') &&
    typeof data === 'object' &&
    data !== null &&
    'publicBookReview' in data &&
    data.publicBookReview === true &&
    scopeSearch(from, bookReviewWindowSearch) === scopeSearch(to, bookReviewWindowSearch)
  );
}

const noSession = () => null;

function useReadingViewer() {
  const client = useContext(QueryClientContext);
  const subscribe = useCallback(
    (notify: () => void) => (client ? subscribeBrowserSession(client, notify, undefined, true) : () => {}),
    [client],
  );
  const read = useCallback(() => {
    if (!client) return null;
    const session = normalizeSessionObservation(sessionStateSnapshot(client)?.data);
    if (session.state === 'signed-in') return `reader:${session.subject}`;
    return session.state === 'signed-out' ? 'anonymous' : null;
  }, [client]);
  return useSyncExternalStore(subscribe, read, noSession);
}

export function useReadingContinuity() {
  const router = useRouter();
  const viewer = useReadingViewer();
  const visit = useRouterState({ select: (state) => state.resolvedLocation });
  const [admitted, setAdmitted] = useState({ visit, viewer });
  if (visit !== admitted.visit || (admitted.viewer === null && viewer !== null)) {
    setAdmitted({ visit, viewer });
  }
  const sameViewer = admitted.viewer === null || viewer === null || admitted.viewer === viewer;
  return useRouterState({
    select: (state) => {
      const pending =
        state.isLoading || state.matches.some((match) => match.status === 'pending' || !!match.isFetching);
      if (!pending) return undefined;
      const continuation = state.matches.at(-1)?.staticData?.continuingReading;
      if (sameViewer && (withinReadingScope(state) || continuation?.(router, state.location.publicHref)))
        return 'retain' as const;
      const pendingMatch = state.matches.find((match) => match.status === 'pending');
      if (pendingMatch && router.routesById[pendingMatch.routeId]?.options.pendingComponent) return 'owned' as const;
      return 'replace' as const;
    },
  });
}
