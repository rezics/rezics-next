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
  before: readonly Cursor[];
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
  const stop = history.subscribe(({ location }) => {
    if (location.state.__TSR_key !== entry.key) dispose();
  });
  function dispose() {
    controller.abort();
    stop();
    pending.delete(history);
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
  const before = entry?.before ?? [];
  const previous = before.at(-1);

  function track(direction: 'next' | 'previous', href: string, choice?: PageChoice, keyboard?: Document) {
    const target = direction === 'next' ? next : previous;
    if (
      target === undefined ||
      (direction === 'next' && target === null) ||
      !key ||
      history.location.state.__TSR_key !== key
    )
      return;
    const prior = direction === 'next' ? [...before, cursor].slice(-limit) : before.slice(0, -1);
    const stop = history.subscribe(({ action, location }) => {
      stop();
      const destination = location.state.__TSR_key;
      if (action.type !== 'PUSH' || !destination || location.href !== href || location.state.__TSR_index !== index + 1)
        return;
      // Back restores the filters used to leave a page. Previous carries the currently applied choice.
      const retained = recent.filter((item) => item.index < index && item.scope === scope).slice(2 - limit);
      retained.push({ key, index, scope, cursor, before, choice });
      const arrived = { key: destination, index: index + 1, scope, cursor: target, before: prior, choice };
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
  return { previous, track, takeFocus, choice: entry?.choice };
}
