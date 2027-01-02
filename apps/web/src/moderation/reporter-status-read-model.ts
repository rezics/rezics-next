import { browserObservation, type BrowserReader } from '../reader/lifetime/index';
import { getLocale } from '../paraglide/runtime.js';
import type { QueryClient } from '@tanstack/react-query';
import type { ReporterStatus } from './reporter-status-model';
import type { PrivateReaderOrigin } from './private-reader-origin';
import {
  createPrivateReaderLifetime,
  preparePrivateReaderRead,
  type PrivateReaderRead,
  type PrivateReaderNavigation,
} from './private-reader-lifetime';

export type ReporterStatusViewer = PrivateReaderOrigin;
export type ReporterStatusResult =
  | { state: 'loaded'; report: ReporterStatus; nativeSourceFingerprint?: string }
  | { state: 'withdrawn'; read: 'loading' | 'unavailable' }
  | { state: 'withdrawn'; read: 'pending'; reportId: string }
  | { state: 'loading' | 'unavailable' | 'concealed' | 'closed' };
export type ReporterStatusRead = PrivateReaderRead & {
  id: string;
  locale?: string;
  browserReader?: BrowserReader;
  generation: string;
  viewer: ReporterStatusViewer | null;
  result:
    | { state: 'loaded'; report: ReporterStatus; nativeSourceFingerprint?: string }
    | { state: 'unavailable' | 'concealed' | 'closed' };
};
export type ReporterStatusReader = (
  input: { id: string; generation: string },
  context?: {
    origin: PrivateReaderOrigin;
    confirmed: boolean;
    isCurrent: () => boolean;
  },
) => Promise<ReporterStatusRead>;
export type ReporterStatusNavigation = PrivateReaderNavigation;
const concealed = { state: 'concealed' } as const;
const unavailable = { state: 'unavailable' } as const;
export const reporterStatusReadKey = (id: string) => JSON.stringify(['reporter-status', id]);

/** The original browser observation precedes actual BFF preparation and survives the loader-to-mount gap. */
export async function prepareReporterStatusRead(
  cache: QueryClient,
  id: string,
  read: ReporterStatusReader,
  signal?: AbortSignal,
): Promise<ReporterStatusRead> {
  const browser = browserObservation(cache).getSnapshot();
  const locale = getLocale();
  const generation = crypto.randomUUID();
  const response = await preparePrivateReaderRead(
    cache,
    reporterStatusReadKey(id),
    async () => {
      try {
        const response = await read({ id, generation });
        if (response.id !== id || response.generation !== generation)
          return { id, generation, viewer: null, readerOrigin: null, result: concealed };
        return response;
      } catch {
        return { id, generation, viewer: null, readerOrigin: null, result: unavailable };
      }
    },
    signal,
  );
  const prepared = {
    ...response,
    locale,
    ...(typeof window !== 'undefined' && browser.state === 'signed-in' ? { browserReader: browser.observation } : {}),
  };
  return response.readerBinding.retired
    ? { ...prepared, viewer: null, result: concealed }
    : !response.readerOrigin && response.result.state === 'loaded'
      ? { ...prepared, viewer: null, result: unavailable }
      : prepared;
}

/** Every reread stays inside this mounted visit and its original viewer. */
export function createReporterStatusJourney(
  cache: QueryClient,
  initial: ReporterStatusRead,
  read: ReporterStatusReader,
  navigation?: ReporterStatusNavigation,
) {
  const owner = createPrivateReaderLifetime(cache, initial, reporterStatusReadKey(initial.id), navigation);
  let result: ReporterStatusResult = initial.result;
  let resultOrigin = initial.readerOrigin;
  let source = initial.result.state === 'loaded' ? initial.result.nativeSourceFingerprint : undefined;
  const locale = initial.locale ?? getLocale();
  const browser = browserObservation(cache);
  let reader = initial.browserReader;
  const healthy = () => {
    const next = browser.getSnapshot();
    if (
      getLocale() !== locale ||
      (reader &&
        (next.state !== 'signed-in' ||
          next.observation.id !== reader.id ||
          next.observation.subject !== reader.subject))
    )
      owner.retire();
    return owner.healthy();
  };
  let generation = 0;
  let busy = false;
  let withdrawalReadback = false;
  // A matching command receipt belongs only to this admitted report and reader.
  let withdrawalConfirmed = false;
  const listeners = new Set<() => void>();
  const publish = (next: ReporterStatusResult) => {
    if (next.state === 'closed' || next.state === 'concealed') withdrawalConfirmed = false;
    if (withdrawalConfirmed && (next.state === 'loading' || next.state === 'unavailable'))
      result = { state: 'withdrawn', read: next.state };
    else if (withdrawalConfirmed && next.state === 'loaded' && next.report.outcome === null)
      result = { state: 'withdrawn', read: 'pending', reportId: next.report.id };
    else result = next;
    for (const listener of listeners) listener();
  };
  const own = (next: ReporterStatusRead) =>
    next.result.state !== 'loaded' ||
    (next.result.report.id === initial.id && next.result.report.reporterId === next.readerOrigin?.subject);
  const snapshot = (): ReporterStatusResult => {
    if (!healthy()) return concealed;
    if ((result.state === 'loaded' || result.state === 'withdrawn') && !owner.available()) return unavailable;
    if (
      result.state === 'loaded' &&
      (result.report.id !== initial.id || result.report.reporterId !== resultOrigin?.subject)
    )
      return concealed;
    return result;
  };
  if (initial.readerOrigin && !own(initial)) owner.retire();
  const canWithdraw = () => {
    if (withdrawalConfirmed || !healthy() || !owner.canCommand()) return false;
    const current = snapshot();
    return current.state === 'loaded' && current.report.outcome === null;
  };
  // Every read keeps the initial browser observation; loading replaces private fields immediately.
  async function reread(from: 'loaded' | 'unavailable' | 'withdrawn', afterWithdrawal = false) {
    if (!healthy() || !owner.isCurrent() || busy || snapshot().state !== from) return;
    busy = true;
    const attempt = ++generation;
    const ticket = owner.ticket();
    const requestGeneration = crypto.randomUUID();
    publish({ state: 'loading' });
    try {
      const origin = resultOrigin ?? initial.readerOrigin;
      const next = await read(
        { id: initial.id, generation: requestGeneration },
        origin
          ? {
              origin,
              confirmed: withdrawalConfirmed,
              isCurrent: () => healthy() && owner.owns(ticket) && attempt === generation,
            }
          : undefined,
      );
      if (!healthy() || !owner.owns(ticket) || attempt !== generation) return;
      if (next.id !== initial.id || next.generation !== requestGeneration || !own(next)) return owner.retire();
      if (!next.readerOrigin && next.result.state === 'unavailable') publish(unavailable);
      else if (await owner.accepts(next)) {
        if (owner.owns(ticket) && attempt === generation) {
          if (next.result.state === 'loaded') {
            const nextSource = next.result.nativeSourceFingerprint;
            if (afterWithdrawal && !nextSource) return publish(unavailable);
            // The explicit command can advance the native token. This fresh read still has
            // to satisfy the original browser, reporter, report ID and request-generation checks.
            if (!afterWithdrawal && source !== undefined && source !== nextSource) return owner.retire();
            source = nextSource;
          }
          // A lagging pending report has not observed the confirmed write yet. The next scoped
          // read can still receive its new native position under this same reader and report.
          if (next.result.state !== 'unavailable')
            withdrawalReadback =
              withdrawalConfirmed && next.result.state === 'loaded' && next.result.report.outcome === null;
          resultOrigin = next.readerOrigin;
          publish(next.result);
        }
      } else owner.retire();
    } catch {
      if (owner.owns(ticket) && attempt === generation) publish(unavailable);
    } finally {
      if (owner.owns(ticket) && attempt === generation) busy = false;
    }
  }
  return {
    retire: owner.retire,
    snapshot,
    // Existing prepared SSR presentation is retained; this is not a private first-paint proof.
    serverSnapshot: () => (initial.viewer && own(initial) ? initial.result : concealed),
    subscribe(listener: () => void) {
      listeners.add(listener);
      const stopBrowser = browser.subscribeCache(() => {
        healthy();
      });
      const observed = browser.getSnapshot();
      if (!reader && observed.state === 'signed-in') reader = observed.observation;
      const stop = owner.subscribe(() => {
        for (const listener of listeners) listener();
      });
      return () => {
        listeners.delete(listener);
        generation++;
        stop();
        stopBrowser();
      };
    },
    isConnected: () => healthy() && owner.isCurrent(),
    isCurrent: () => healthy() && owner.isCurrent() && owner.available() && snapshot().state === 'loaded',
    canWithdraw,
    revalidateWithdrawal(response: 'withdrawn' | 'revalidate' = 'revalidate') {
      if (!canWithdraw()) return;
      withdrawalConfirmed = response === 'withdrawn';
      withdrawalReadback = true;
      return reread('loaded', true);
    },
    retry: () => reread(snapshot().state === 'withdrawn' ? 'withdrawn' : 'unavailable', withdrawalReadback),
    refresh: () => reread('loaded'),
  };
}
