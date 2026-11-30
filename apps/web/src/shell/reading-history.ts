import { createBrowserHistory } from '@tanstack/react-router';

type EntryMode = 'push' | 'replace';
type Fragment = `#${string}`;
const readingWrites = new WeakMap<
  History,
  (mode: EntryMode, state: Record<string, unknown>, fragment?: Fragment) => void
>();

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
  const writeEntry = (mode: EntryMode, state: Record<string, unknown>, fragment?: Fragment) => {
    writing = mode;
    try {
      if (fragment !== undefined) {
        // An in-page fragment preserves the current entry's navigation key and index.
        browser.history.replaceState(state, '', fragment);
        return;
      }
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

export function replaceReadingFragment(browser: Window, fragment: Fragment) {
  const state = browser.history.state;
  const write = readingWrites.get(browser.history);
  if (write) return write('replace', state, fragment);
  browser.history.replaceState(state, '', fragment);
}
