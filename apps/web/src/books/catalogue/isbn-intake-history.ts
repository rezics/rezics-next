import type { AnyRouter } from '@tanstack/react-router';
import { browserSessionOwner, cachedBrowserSession } from '../../session/browser-state';
import { normalizeBookIsbn } from './isbn-intake';

const stateKey = 'bookIsbnReturn';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export type BookIsbnBookmark =
  | { isbn: string; action: 'edition' | 'copy'; editionId: string }
  | { isbn: string; action: 'contribute' };

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
}

export function bookIsbnReturn(state: unknown): BookIsbnBookmark | undefined {
  const value = record(record(state)?.[stateKey]);
  if (!value) return;
  const { isbn, action, editionId } = value;
  if (typeof isbn !== 'string' || normalizeBookIsbn(isbn) !== isbn) return;
  if (action === 'contribute') return { isbn, action };
  if ((action === 'edition' || action === 'copy') && typeof editionId === 'string' && uuid.test(editionId))
    return { isbn, action, editionId };
}

/** The lookup and opener belong to the initiating entry. Never cache labels, matches or draft data. */
export function writeBookIsbnReturn(history: Pick<History, 'state' | 'replaceState'>, bookmark?: BookIsbnBookmark) {
  try {
    const state = record(history.state);
    if (!bookmark && (!state || !(stateKey in state))) return;
    const next = { ...state };
    if (bookmark) next[stateKey] = bookmark;
    else delete next[stateKey];
    history.replaceState(next, '');
  } catch {
    // The ordinary destination still works when the browser disallows history replacement.
  }
}

// Back can cancel an Edition while Books is still mounted. Only this unfinished
// navigation needs an explicit return read. A committed visit restores on mount.
export async function openBookEdition(router: AnyRouter, href: string, signal: AbortSignal) {
  const origin = router.history.location;
  const target = new URL(href, window.location.origin);
  let pushed = false;
  let arrival: typeof origin | undefined;
  const stop = router.history.subscribe(({ action, location }) => {
    if (!pushed && action.type === 'PUSH' && new URL(location.href, target).href === target.href) {
      pushed = true;
      return;
    }
    stop();
    if (
      pushed &&
      (action.type === 'BACK' || action.type === 'GO') &&
      origin.state.__TSR_key &&
      location.state.__TSR_key === origin.state.__TSR_key &&
      location.href === origin.href
    )
      arrival = location;
  });
  signal.addEventListener('abort', stop, { once: true });
  try {
    await router.navigate({ href });
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
  if (arrival === router.history.location && !signal.aborted) return bookIsbnReturn(window.history.state);
}

// The ISBN answer is public. A signed-in reader's navigation and focus belong
// to that session, even when the same account returns before the read settles.
export function captureBookIsbnReader() {
  const { client, revision } = browserSessionOwner.getSnapshot();
  const signedIn = client !== null && cachedBrowserSession(client).state === 'signed-in';
  return () => !signedIn || browserSessionOwner.getSnapshot().revision === revision;
}

// A same-page change may remount the route. Only the next pushed entry can consume
// the submit or clear gesture. Its URL and browser state never authorize a redirect.
const gestures = new WeakMap<AnyRouter, { key: string; current(): boolean; stop(): void }>();

export function changeBookIsbn(router: AnyRouter, locale: string, isbn?: string) {
  const href = `/${locale}/books${isbn ? '?isbn=' + isbn : ''}`;
  const current = captureBookIsbnReader();
  let pushed = false;
  const stop = router.history.subscribe(({ action, location }) => {
    const key = location.state.__TSR_key;
    if (!pushed && action.type === 'PUSH' && location.href === href && key) {
      pushed = true;
      gestures.set(router, { key, current, stop });
      return;
    }
    // A reader may leave before the loader settles. Returning to that key is now a link visit.
    if (gestures.get(router)?.stop === stop) gestures.delete(router);
    stop();
  });
  void router.navigate({ href, resetScroll: false }).finally(() => {
    if (!pushed) stop();
  });
}

export function consumeBookGesture(router: AnyRouter) {
  const gesture = gestures.get(router);
  if (!gesture) return;
  gesture.stop();
  gestures.delete(router);
  if (gesture.key === router.history.location.state.__TSR_key) return gesture.current;
}
