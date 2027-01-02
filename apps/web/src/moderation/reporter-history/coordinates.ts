import type { QueryClient } from '@tanstack/react-query';
import { browserObservation } from '../../reader/lifetime/index';
import type { PrivateReaderOrigin } from '../private-reader-origin';
import type { ReporterHistoryQuery } from './model';

export type Movement = 'next' | 'previous' | 'first' | 'selection' | 'restart' | 'replace';
export type HistoryContinuation = {
  origin: PrivateReaderOrigin;
  source: string;
  visited: readonly (string | null)[];
};
export const sameCoordinate = (a: ReporterHistoryQuery, b: ReporterHistoryQuery) =>
  a.cursor === b.cursor && a.reportId === b.reportId;

/** Operands only: eight admitted predecessors, current, and one uncommitted target. */
export function createHistoryCoordinates() {
  let owner: symbol | undefined;
  let predecessors: ReporterHistoryQuery[] = [];
  let page: number | null = null;
  let current: ReporterHistoryQuery | undefined;
  let staged: { query: ReporterHistoryQuery; movement: Movement; id: symbol } | undefined;
  const clear = () => {
    owner = undefined;
    predecessors = [];
    page = null;
    current = undefined;
    staged = undefined;
  };
  return {
    clear,
    claim: (identity: symbol) => {
      owner = identity;
    },
    retire: (identity: symbol) => {
      if (owner === identity) clear();
    },
    trail: () => ({ page, prior: predecessors.map((query) => query.cursor) }),
    previous: (cursor?: string) =>
      cursor === undefined ? predecessors.at(-1) : predecessors.findLast((query) => query.cursor === cursor),
    stage(query: ReporterHistoryQuery, movement: Movement) {
      staged = { query: { ...query }, movement, id: Symbol() };
    },
    capture: (query: ReporterHistoryQuery) => (staged && sameCoordinate(staged.query, query) ? staged.id : undefined),
    acceptsAddress: (query: ReporterHistoryQuery) =>
      !!((staged && sameCoordinate(staged.query, query)) || (current && sameCoordinate(current, query))),
    admit(query: ReporterHistoryQuery, ticket?: symbol) {
      if (staged && staged.id === ticket && sameCoordinate(staged.query, query)) {
        const previous = predecessors.findLastIndex((candidate) => sameCoordinate(candidate, query));
        if (staged.movement === 'previous' && previous >= 0) {
          if (page !== null) page -= predecessors.length - previous;
          predecessors = predecessors.slice(0, previous);
        } else if (staged.movement === 'next' && current) {
          predecessors = [...predecessors, current].slice(-8);
          if (page !== null) page++;
        } else if (staged.movement !== 'replace' || !current) {
          predecessors = [];
          page = query.cursor === undefined ? 1 : null;
        }
        current = { ...query };
        staged = undefined;
      } else if (!current || !sameCoordinate(current, query)) {
        clear();
        page = query.cursor === undefined ? 1 : null;
        current = { ...query };
      }
    },
  };
}
export type HistoryCoordinates = ReturnType<typeof createHistoryCoordinates>;
const visits = new WeakMap<QueryClient, ReturnType<typeof createRouteCoordinates>>();
function createRouteCoordinates(cache: QueryClient) {
  const coordinates = createHistoryCoordinates();
  const browser = browserObservation(cache);
  let observation = browser.getSnapshot();
  let locale: string | undefined;
  let source: string | undefined;
  let router: object | undefined;
  let cancelFocus = () => {};
  let status: string | undefined;
  let returning: string | undefined;
  let returned: string | undefined;
  // Private comparison data lives only for the route handoff, never in history or the URL.
  let epoch = 0;
  let continuing: (HistoryContinuation & { query: ReporterHistoryQuery; current: () => boolean }) | undefined;
  const continuation = (query: ReporterHistoryQuery) =>
    continuing && sameCoordinate(continuing.query, query) ? continuing : undefined;
  const clear = () => {
    epoch++;
    cancelFocus();
    coordinates.clear();
    source = undefined;
    status = undefined;
    returning = undefined;
    returned = undefined;
  };
  // Reuse the installed browser observation; no independent session observer.
  browser.subscribeCache((event) => {
    const next = browser.getSnapshot();
    const admission = event.query.queryKey[0] === 'exposure' && event.query.queryKey[1] === 'viewer';
    const replaced =
      event.type === 'removed' ||
      (event.type === 'updated' && ['success', 'error', 'setState'].includes(event.action.type));
    if (next !== observation || (admission && replaced)) clear();
    observation = next;
  });
  observation = browser.getSnapshot();
  return {
    ...coordinates,
    continuation,
    beginContinuation(query: ReporterHistoryQuery, check: HistoryContinuation) {
      const observed = epoch;
      const entry = { ...check, query, current: (): boolean => continuing === entry && epoch === observed };
      continuing = entry;
      return () => {
        if (continuing === entry) continuing = undefined;
      };
    },
    cancelFocus: (cancel: () => void) => {
      cancelFocus = cancel;
    },
    isRouter: (candidate: object) => router === candidate,
    clear,
    eligible(nextLocale: string, nextSource?: string) {
      if (locale !== nextLocale || (source !== undefined && nextSource !== undefined && source !== nextSource)) clear();
      locale = nextLocale;
      if (nextSource !== undefined) source = nextSource;
    },
    bind(nextRouter: object) {
      if (router === nextRouter) return false;
      clear();
      router = nextRouter;
      return true;
    },
    status(reportId: string) {
      status = reportId;
    },
    returnedReport: () => returned,
    navigating(path: string, query: ReporterHistoryQuery | null) {
      if (status && path === `/moderation/reports/${status}`) {
        returning = status;
        status = undefined;
        return;
      }
      if (
        path.replace(/\/$/, '') === '/moderation/reports' &&
        query &&
        (coordinates.capture(query) || continuation(query) || (returning && coordinates.acceptsAddress(query)))
      ) {
        returned = returning;
        returning = undefined;
        return;
      }
      clear();
    },
  };
}
export function routeHistoryCoordinates(cache: QueryClient) {
  let visit = visits.get(cache);
  if (!visit) {
    visit = createRouteCoordinates(cache);
    visits.set(cache, visit);
  }
  return visit;
}
