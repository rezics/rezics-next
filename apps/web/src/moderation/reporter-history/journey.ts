import type { QueryClient } from '@tanstack/react-query';
import { browserObservation, type BrowserReader } from '../../reader/lifetime/index';
import {
  createPrivateReaderLifetime,
  preparePrivateReaderRead,
  type PrivateReaderNavigation,
  type PrivateReaderRead,
} from '../private-reader-lifetime';
import { privateReaderHeaders, samePrivateReader } from '../private-reader-origin';
import { historyReadScope, reporterHistoryQuery, type ReporterHistoryQuery } from './model';
import type { ReporterHistoryResult } from './read';
import {
  createHistoryCoordinates,
  routeHistoryCoordinates,
  type HistoryCoordinates,
  type HistoryContinuation,
  type Movement,
} from './coordinates';

export type ReporterHistoryRead = PrivateReaderRead & { result: ReporterHistoryResult };
const preparationDelays = [1500, 3000, 6000];
export type ReporterHistoryReader = (
  query: ReporterHistoryQuery,
  headers?: HeadersInit,
) => Promise<ReporterHistoryRead>;
export type ReporterHistoryVisit = ReporterHistoryRead & {
  query: ReporterHistoryQuery;
  locale: string;
  generation: string;
  browserReader?: BrowserReader;
  movement?: symbol;
  visited?: readonly (string | null)[];
};
export type ReporterHistoryNavigation = PrivateReaderNavigation & {
  /** Served routes commit operands and prepare a new visit. They never invoke this visit's local reader. */
  coordinates?: HistoryCoordinates;
  request?: (query: ReporterHistoryQuery, following?: HistoryContinuation) => Promise<void>;
  openStatus?: (reportId: string, cursor?: string) => Promise<void>;
};
export type ReporterHistoryState = ReporterHistoryResult | { state: 'loading' | 'retired' };
const unavailable = { state: 'unavailable' } as const;
const retired = { state: 'retired' } as const;
const key = (query: ReporterHistoryQuery, locale: string) =>
  JSON.stringify(['reporter-history', locale, query.cursor ?? null, query.reportId ?? null]);

/** Capture the independent browser session before the prepared server read, including the loader/mount gap. */
export async function prepareReporterHistoryVisit(
  cache: QueryClient,
  operands: ReporterHistoryQuery,
  locale: string,
  read: ReporterHistoryReader,
  signal?: AbortSignal,
): Promise<ReporterHistoryVisit> {
  const coordinates = routeHistoryCoordinates(cache);
  coordinates.eligible(locale);
  const movement = coordinates.capture(operands);
  const following = coordinates.continuation(operands);
  const browser = browserObservation(cache).getSnapshot();
  const query = Object.freeze(reporterHistoryQuery(operands));
  const response = await preparePrivateReaderRead(
    cache,
    key(query, locale),
    async () => {
      try {
        if (!following) return await read(query);
        const headers = await privateReaderHeaders(following.origin, historyReadScope(query));
        const denied = { readerOrigin: null, result: { state: 'denied' as const } };
        if (!following.current() || signal?.aborted) return denied;
        const next = await read(query, headers);
        if (!following.current() || signal?.aborted) return denied;
        if (next.readerOrigin && !samePrivateReader(following.origin, next.readerOrigin)) return denied;
        if (
          next.result.state === 'loaded' &&
          (!next.readerOrigin || next.result.nativeSourceFingerprint !== following.source)
        )
          return denied;
        return next;
      } catch {
        return { readerOrigin: null, result: unavailable };
      }
    },
    signal,
  );
  const retired =
    response.readerBinding.retired || (following && (!following.current() || response.result.state === 'denied'));
  return {
    ...response,
    ...(retired ? { readerBinding: { ...response.readerBinding, retired: true } } : {}),
    result: retired ? { state: 'denied' } : response.result,
    query,
    locale,
    generation: crypto.randomUUID(),
    ...(movement ? { movement } : {}),
    ...(following ? { visited: following.visited } : {}),
    ...(typeof window !== 'undefined' && browser.state === 'signed-in' ? { browserReader: browser.observation } : {}),
  };
}

/** One visit, one replacement page and one exact selection. No prefetch or accumulated rows. */
export function createReporterHistoryJourney(
  cache: QueryClient,
  initial: ReporterHistoryVisit,
  read: ReporterHistoryReader,
  currentLocale: () => string,
  navigation?: ReporterHistoryNavigation,
) {
  const { locale, query: originalQuery, readerOrigin, readerBinding } = initial;
  const owner = createPrivateReaderLifetime(
    cache,
    { ...(readerOrigin === undefined ? {} : { readerOrigin }), ...(readerBinding ? { readerBinding } : {}) },
    key(originalQuery, locale),
    navigation,
  );
  const coordinates = navigation?.coordinates ?? createHistoryCoordinates();
  const coordinateOwner = Symbol();
  let movementTicket = initial.movement;
  let intentional = false;
  let result: ReporterHistoryState = initial.result;
  let query = originalQuery;
  let pending = query;
  let visited = initial.visited ?? [];
  let source = initial.result.state === 'loaded' ? initial.result.nativeSourceFingerprint : null;
  let serverResult: ReporterHistoryState = readerOrigin ? initial.result : unavailable;
  let busy = false;
  let generation = 0;
  const listeners = new Set<() => void>();
  const browser = browserObservation(cache);
  let reader = initial.browserReader;
  const browserCurrent = () => {
    const next = browser.getSnapshot();
    return (
      !reader ||
      (next.state === 'signed-in' && next.observation.id === reader.id && next.observation.subject === reader.subject)
    );
  };
  const publish = (next: ReporterHistoryState) => {
    serverResult = next;
    result = next;
    for (const listener of listeners) listener();
  };
  const healthy = () => {
    if (currentLocale() !== locale || !browserCurrent()) owner.retire();
    return owner.healthy();
  };
  const snapshot = (): ReporterHistoryState => {
    if (!healthy()) {
      result = retired;
      serverResult = retired;
      source = null;
      if (!intentional) coordinates.retire(coordinateOwner);
      return retired;
    }
    coordinates.claim(coordinateOwner);
    if (result.state === 'loaded') {
      if (!owner.available()) return unavailable;
      if (navigation?.coordinates) routeHistoryCoordinates(cache).eligible(locale, result.nativeSourceFingerprint);
      if (result.page.state === 'ready') coordinates.admit(query, movementTicket);
    }
    return result;
  };
  const current = () => healthy() && owner.isCurrent();
  async function request(operands: ReporterHistoryQuery, movement?: Movement, following?: HistoryContinuation) {
    if (!current() || busy) return;
    visited = following?.visited ?? [];
    if (movement) coordinates.stage(operands, movement);
    movementTicket = coordinates.capture(operands);
    busy = true;
    pending = Object.freeze(reporterHistoryQuery(operands));
    const attempt = ++generation;
    const ticket = owner.ticket();
    // Drop the old page before any asynchronous work, including failed continuations.
    publish({ state: 'loading' });
    if (navigation?.request) {
      // The route loader is the sole publisher. Retire before handing off, even for same-address reloads.
      intentional = true;
      owner.retire();
      try {
        await navigation.request(pending, following);
      } catch {
        intentional = false;
        coordinates.retire(coordinateOwner);
      }
      return;
    }
    try {
      const headers = following ? await privateReaderHeaders(following.origin, historyReadScope(pending)) : undefined;
      if (!current() || !owner.owns(ticket) || attempt !== generation) return;
      const next = headers ? await read(pending, headers) : await read(pending);
      if (!current() || !owner.owns(ticket) || attempt !== generation) return;
      if (!next.readerOrigin && next.result.state === 'unavailable') return publish(unavailable);
      if (!(await owner.accepts(next))) return owner.retire();
      if (!current() || !owner.owns(ticket) || attempt !== generation) return;
      if (next.result.state === 'loaded') {
        if (source !== null && source !== next.result.nativeSourceFingerprint) return owner.retire();
        source = next.result.nativeSourceFingerprint;
      }
      query = pending;
      publish(next.result);
    } catch {
      if (current() && owner.owns(ticket) && attempt === generation) publish(unavailable);
    } finally {
      if (attempt === generation) busy = false;
    }
  }
  return {
    snapshot,
    continuation(value: ReporterHistoryState, returnId?: string) {
      if (!readerOrigin || value.state !== 'loaded' || value.page.entries.length) return null;
      const { page, nativeSourceFingerprint } = value;
      const preparing = page.state === 'preparing';
      let target = query;
      if (!preparing) {
        const cursor = page.nextCursor;
        if (cursor === null || query.reportId !== undefined || returnId) return null;
        if (
          !cursor ||
          cursor === query.cursor ||
          visited.includes(cursor) ||
          coordinates.trail().prior.includes(cursor)
        )
          return 'cycle' as const;
        target = { cursor };
      }
      const delay = preparationDelays[visited.length];
      if (delay === undefined) return null;
      return {
        delay: preparing ? delay : 0,
        run: () => {
          if (snapshot() !== value || !current() || busy) return;
          return request(target, preparing ? undefined : 'replace', {
            origin: readerOrigin,
            source: nativeSourceFingerprint,
            visited: [...visited, query.cursor ?? null],
          });
        },
      };
    },
    openStatus: async (reportId: string, cursor?: string) => {
      const selected = snapshot();
      if (
        busy ||
        !current() ||
        !navigation?.openStatus ||
        selected.state !== 'loaded' ||
        !selected.page.entries.some((entry) => entry.id === reportId) ||
        query.cursor !== cursor
      )
        return;
      busy = true;
      intentional = true;
      try {
        await navigation.openStatus(reportId, cursor);
      } catch {
        intentional = false;
        if (!current()) coordinates.retire(coordinateOwner);
      } finally {
        busy = false;
        if (current()) intentional = false;
      }
    },
    // Admission remains mandatory on the browser, even after a server rendering.
    serverSnapshot: () => serverResult,
    operands: () => pending,
    retire: () => {
      owner.retire();
      publish(retired);
      source = null;
      if (!intentional) coordinates.retire(coordinateOwner);
    },
    isConnected: current,
    isCurrent: () => current() && owner.available() && snapshot().state === 'loaded',
    subscribe(listener: () => void) {
      listeners.add(listener);
      const stopBrowser = browser.subscribeCache(() => {
        if (!browserCurrent()) owner.retire();
      });
      const observed = browser.getSnapshot();
      if (!reader && observed.state === 'signed-in') reader = observed.observation;
      const stop = owner.subscribe(() => {
        if (!owner.healthy()) {
          source = null;
          if (!intentional) coordinates.retire(coordinateOwner);
          publish(retired);
        } else listener();
      });
      return () => {
        listeners.delete(listener);
        generation++;
        stop();
        stopBrowser();
      };
    },
    retry: () => (['unavailable', 'denied'].includes(snapshot().state) ? request(pending) : Promise.resolve()),
    refresh: () => (snapshot().state === 'loaded' ? request(query) : Promise.resolve()),
    next: () => {
      const value = snapshot();
      return value.state === 'loaded' && value.page.nextCursor !== null
        ? request({ ...query, cursor: value.page.nextCursor }, 'next')
        : Promise.resolve();
    },
    trail: coordinates.trail,
    previous: (cursor?: string) => {
      const target = coordinates.previous(cursor);
      return snapshot().state === 'loaded' && target ? request(target, 'previous') : Promise.resolve();
    },
    hasPrevious: () => coordinates.previous() !== undefined,
    first: () =>
      snapshot().state === 'loaded'
        ? request(query.reportId === undefined ? {} : { reportId: query.reportId }, 'first')
        : Promise.resolve(),
    // Restart is explicit and also drops the selected ID bound into the expired cursor.
    restart: () => (snapshot().state === 'expired' ? request({}, 'restart') : Promise.resolve()),
  };
}
