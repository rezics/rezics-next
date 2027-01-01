import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../search/visited-pages';
import type { RouterHistory } from '@tanstack/react-router';

type Cursor = string | null;
export type ReplyFilter = 'all' | 'with' | 'zero' | 'unknown';
export type DateChoice = 'all' | 'today' | 'current7' | 'previous7' | 'current28' | 'previous28' | 'undated';
export type PageChoice = { query: string; reply: ReplyFilter; date: DateChoice; recent: boolean; until: number };
type Entry = {
  key: string;
  index: number;
  scope: string;
  cursor: Cursor;
  trail: PageTrail;
  choice: PageChoice | undefined;
};

// Only a verified page move can transfer a private choice. The URL and browser history contain no filter text.
// A new tab, reload or direct visit to the same cursor has no matching entry.
const limit = 8;
const entries = new WeakMap<RouterHistory, Entry[]>();

// Keep keyboard paging independent of Back to an opening. A new gesture while the page
// loads, or a second route change, cancels the transfer even if focus returns to the body.
const pending = new WeakMap<RouterHistory, { entry: Entry; dispose: () => void }>();
function prepareFocus(history: RouterHistory, entry: Entry, document: Document) {
  const controller = new AbortController();
  const stop = history.subscribe(({ action, location }) => {
    // An accepted empty page can transfer this same keyboard request to the replacement.
    if (action.type === 'REPLACE') {
      queueMicrotask(() => {
        if (location.state.__TSR_key !== entry.key) dispose();
      });
    } else if (location.state.__TSR_key !== entry.key) dispose();
  });
  function dispose() {
    controller.abort();
    stop();
    if (pending.get(history)?.entry === entry) pending.delete(history);
  }
  pending.set(history, { entry, dispose });
  const options = { capture: true, signal: controller.signal };
  document.addEventListener('keydown', dispose, options);
  document.addEventListener('pointerdown', dispose, options);
  document.addEventListener(
    'focusin',
    (event) => {
      if (event.target !== document.getElementById('main-content')) dispose();
    },
    options,
  );
  document.defaultView?.addEventListener('pagehide', dispose, options);
}

export function conversationFrontier(history: RouterHistory, scope: string, cursor: Cursor, next: Cursor) {
  const { __TSR_key: key, __TSR_index: index } = history.location.state;
  const recent = entries.get(history) ?? [];
  const entry = recent.find(
    (item) => item.key === key && item.index === index && item.scope === scope && item.cursor === cursor,
  );
  const trail = entry?.trail ?? startTrail(cursor ?? undefined);
  const previous = trail.prior.length ? (trail.prior.at(-1) ?? null) : undefined;

  function track(direction: PageMove, href: string, choice?: PageChoice, keyboard?: Document, retainedCursor?: string) {
    const target = direction === 'next' ? next : direction === 'first' ? null : (retainedCursor ?? previous);
    if (
      target === undefined ||
      (direction === 'previous' && !trail.prior.includes(target ?? undefined)) ||
      (direction === 'next' && target === null) ||
      !key ||
      history.location.state.__TSR_key !== key
    )
      return;
    const destinationTrail = advanceTrail(trail, cursor ?? undefined, target ?? undefined, direction, limit);
    const stop = history.subscribe(({ action, location }) => {
      stop();
      const destination = location.state.__TSR_key;
      if (action.type !== 'PUSH' || !destination || location.href !== href || location.state.__TSR_index !== index + 1)
        return;
      // Back restores the filters used to leave a page. Previous carries the currently applied choice.
      const retained = recent.filter((item) => item.index < index && item.scope === scope).slice(2 - limit);
      retained.push({ key, index, scope, cursor, trail, choice });
      const arrived = { key: destination, index: index + 1, scope, cursor: target, trail: destinationTrail, choice };
      retained.push(arrived);
      if (keyboard) prepareFocus(history, arrived, keyboard);
      entries.set(history, retained);
    });
    return stop;
  }

  function takeFocus() {
    const request = pending.get(history);
    if (!request || request.entry !== entry) return false;
    request.dispose();
    return true;
  }
  function arrived(destination: string, target: Cursor) {
    const position = entry ?? { key: destination, index, scope, cursor, trail, choice: undefined };
    position.key = destination;
    position.cursor = target;
    if (!target) position.trail = startTrail(undefined);
    const retained = target ? recent.filter((item) => item !== position && item.scope === scope).slice(1 - limit) : [];
    entries.set(history, [...retained, position]);
  }
  return { previous, trail, track, takeFocus, choice: entry?.choice, arrived };
}
