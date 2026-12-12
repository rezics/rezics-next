import type { AnyRouter } from '@tanstack/react-router';

type History = AnyRouter['history'];
type Cursor = string | null;
type Entry = {
  key: string;
  index: number;
  scope: string;
  cursor: string;
  before: readonly Cursor[];
};

// Keep at most eight recent history entries, each with up to eight prior coordinates.
// A new tab, reload or direct visit to the same cursor has no matching entry.
const limit = 8;
const entries = new WeakMap<History, Entry[]>();

export function conversationFrontier(history: History, scope: string, cursor: Cursor, next: Cursor) {
  const { __TSR_key: key, __TSR_index: index } = history.location.state;
  const recent = entries.get(history) ?? [];
  const before =
    recent.find(
      (entry) => entry.key === key && entry.index === index && entry.scope === scope && entry.cursor === cursor,
    )?.before ?? [];
  const previous = before.at(-1);

  function track(direction: 'next' | 'previous', href: string) {
    const target = direction === 'next' ? next : previous;
    // A cursorless destination always starts a fresh path, including Previous from page two.
    if (!target || !key || history.location.state.__TSR_key !== key) return;
    const prior = direction === 'next' ? [...before, cursor].slice(-limit) : before.slice(0, -1);
    const stop = history.subscribe(({ action, location }) => {
      stop();
      const destination = location.state.__TSR_key;
      if (
        action.type !== 'PUSH' ||
        !destination ||
        location.href !== href ||
        location.state.__TSR_index !== index + 1
      )
        return;
      // A push after Back replaces the forward branch. Back and Forward themselves never edit the trail.
      const retained = recent.filter((entry) => entry.index <= index).slice(1 - limit);
      retained.push({ key: destination, index: index + 1, scope, cursor: target, before: prior });
      entries.set(history, retained);
    });
    return stop;
  }

  return { previous, track };
}
