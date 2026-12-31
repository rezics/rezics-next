import { isPlatformClosedError } from '../kernel/platform-closed';
import { readWithin } from '../kernel/read-deadline';
import { searchReadTimeout } from './search-read-timeout';
import {
  createRealmDiscoveryWindow,
  isAdmittedRealmDiscoveryState,
  reduceRealmDiscovery,
  requireRealmDiscoveryRestart,
  type RealmDiscoveryPage,
  type RealmDiscoveryWindow,
} from './realm-discovery-loader';

/** Content accepts Realm cursors up to 4096 characters; progress state keeps at most one such cursor. */
export const REALM_DISCOVERY_CURSOR_MAX_LENGTH = 4096;

export type RealmPageProgress = Readonly<{
  cursor?: string;
  anchor?: string;
  power: number;
  distance: number;
  started: boolean;
}>;

export function initialRealmPageProgress(): RealmPageProgress {
  return { power: 1, distance: 0, started: false };
}

/** Brent's constant-space cycle check over opaque continuation cursors. */
export function advanceRealmPageProgress(
  previous: RealmPageProgress,
  requestedCursor: string | undefined,
  nextCursor: string | null,
): RealmPageProgress | null {
  if (previous.cursor !== requestedCursor) return null;
  if (
    nextCursor !== null &&
    (typeof nextCursor !== 'string' || nextCursor.length === 0 || nextCursor.length > REALM_DISCOVERY_CURSOR_MAX_LENGTH)
  )
    return null;
  if (nextCursor === null)
    return {
      ...(previous.anchor !== undefined ? { anchor: previous.anchor } : {}),
      power: previous.power,
      distance: previous.distance,
      started: true,
    };
  if (!previous.started) return { cursor: nextCursor, anchor: nextCursor, power: 1, distance: 0, started: true };
  if (nextCursor === previous.anchor) return null;

  const distance = previous.distance + 1;
  if (!Number.isSafeInteger(distance)) return null;
  if (distance === previous.power) {
    const power = previous.power * 2;
    if (!Number.isSafeInteger(power)) return null;
    return { cursor: nextCursor, anchor: nextCursor, power, distance: 0, started: true };
  }
  return { ...previous, cursor: nextCursor, distance };
}

export type RealmPageReader = (input: Readonly<{ cursor?: string; signal: AbortSignal }>) => Promise<unknown>;

/** Shared explicit-page controller for Search and header Realm browsing. */
export function createRealmPageProgress(input: {
  initial?: RealmDiscoveryPage;
  startCursor?: string;
  read: RealmPageReader;
  publish: (window: RealmDiscoveryWindow) => void;
}) {
  const initial = input.startCursor === undefined ? input.initial : undefined;
  let window = createRealmDiscoveryWindow(initial ?? { kind: 'loading' });
  let progress = initialRealmPageProgress();
  let acceptedCursor: string | undefined;
  if (input.startCursor !== undefined) {
    const next = advanceRealmPageProgress(progress, undefined, input.startCursor);
    if (next) progress = next;
    else window = createRealmDiscoveryWindow({ kind: 'restart' });
  } else if (window.state.kind === 'ready') {
    const next = advanceRealmPageProgress(progress, undefined, window.state.next);
    if (next) progress = next;
    else window = requireRealmDiscoveryRestart(window);
  }

  let active: AbortController | undefined;
  let disposed = false;
  let started = false;

  const update = (page: unknown) => {
    window = reduceRealmDiscovery(window, page);
    input.publish(window);
  };

  const request = async (restart = false) => {
    if (disposed || active || window.state.kind === 'closed') return;
    if (!restart && window.state.kind === 'ready' && window.state.next === null) return;
    if (restart) progress = initialRealmPageProgress();
    const cursor = progress.cursor;
    const controller = new AbortController();
    active = controller;
    update({ kind: 'loading' });
    try {
      const page = await readWithin(
        (signal) => input.read({ ...(cursor !== undefined ? { cursor } : {}), signal }),
        controller.signal,
        searchReadTimeout,
      );
      if (disposed || controller.signal.aborted) return;
      if (isAdmittedRealmDiscoveryState(page) && page.kind === 'ready') {
        const next = advanceRealmPageProgress(progress, cursor, page.next);
        if (!next) {
          update({ kind: 'restart' });
          return;
        }
        progress = next;
        acceptedCursor = cursor;
      }
      update(page);
    } catch (error) {
      if (!disposed && !controller.signal.aborted)
        update({ kind: isPlatformClosedError(error) ? 'closed' : 'unavailable' });
    } finally {
      if (active === controller) active = undefined;
    }
  };

  return {
    snapshot: () => window,
    currentCursor: () => (window.state.kind === 'ready' ? acceptedCursor : undefined),
    start() {
      if (started || disposed) return;
      started = true;
      if (!initial && !window.restart) return request();
    },
    next() {
      if (
        window.retry ||
        window.state.kind !== 'ready' ||
        window.state.next === null ||
        window.state.next !== progress.cursor
      ) {
        if (window.state.kind === 'ready' && window.state.next !== null && window.state.next !== progress.cursor) {
          window = requireRealmDiscoveryRestart(window);
          input.publish(window);
        }
        return;
      }
      return request();
    },
    first() {
      if (window.state.kind !== 'ready' || window.retry || acceptedCursor === undefined) return;
      return request(true);
    },
    retry() {
      if (!window.retry || window.pending) return;
      return request(window.restart || (acceptedCursor !== undefined && progress.cursor === undefined));
    },
    dispose() {
      disposed = true;
      active?.abort();
    },
  };
}
