import { createBrowserHistory } from '@tanstack/react-router';

type EntryMode = 'push' | 'replace';
const readingWrites = new WeakMap<History, (mode: EntryMode, state: Record<string, unknown>) => void>();

/** A reading can add a Back/Forward entry without starting a route loader for its current address. */
export function createReadingHistory(browser: Window) {
  const history = createBrowserHistory({ window: browser });
  const subscribe = history.subscribe;
  let writing: EntryMode | undefined;
  history.subscribe = (listener) =>
    subscribe((event) => {
      if (
        (writing === 'push' && event.action.type === 'PUSH') ||
        (writing === 'replace' && event.action.type === 'REPLACE')
      )
        return;
      listener(event);
    });
  const writeEntry = (mode: EntryMode, state: Record<string, unknown>) => {
    writing = mode;
    try {
      // The history owner assigns each entry its navigation key and index.
      history[mode](history.location.href, state, { ignoreBlocker: true });
      history.flush();
    } finally {
      writing = undefined;
    }
  };
  readingWrites.set(browser.history, writeEntry);
  const destroy = history.destroy;
  history.destroy = () => {
    if (readingWrites.get(browser.history) === writeEntry) readingWrites.delete(browser.history);
    destroy();
  };
  return history;
}

export function saveReadingEntry(browser: Window, mode: EntryMode, state: Record<string, unknown>) {
  const write = readingWrites.get(browser.history);
  if (write) return write(mode, state);
  if (mode === 'push') browser.history.pushState(state, '', browser.location.href);
  else browser.history.replaceState(state, '', browser.location.href);
}
