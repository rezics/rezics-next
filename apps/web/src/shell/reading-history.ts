import { createBrowserHistory, type RouterHistory } from '@tanstack/react-router';

/** Embedded routes can own their current entry independently of the enclosing document. */
export type LocatorHistory = RouterHistory & { replaceLocator?(url: URL): void };

type EntryMode = 'push' | 'replace';
type Fragment = `#${string}`;
const readingWrites = new WeakMap<
  History,
  (mode: EntryMode, state: Record<string, unknown>, locator?: Fragment | URL) => void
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
  const writeEntry = (mode: EntryMode, state: Record<string, unknown>, locator?: Fragment | URL) => {
    writing = mode;
    try {
      if (locator !== undefined) {
        // An in-page locator preserves the current entry's navigation key and index.
        browser.history.replaceState(state, '', locator);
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

/** Update only the current private release locator. The mounted authoring command
 * owns this change. Entering a different URL still runs the route and its guards. */
export function replaceStudioStage(browser: Window, history: LocatorHistory, stageId: string | null) {
  const url = new URL(history.location.href, browser.location.href);
  if (stageId) url.searchParams.set('stageId', stageId);
  else url.searchParams.delete('stageId');
  if (history.replaceLocator) history.replaceLocator(url);
  else replaceReadingLocator(browser, url);
  return url.pathname + url.search + url.hash;
}

/** Record a new reading position on the same route without starting a document navigation. */
export function replaceReadingLocator(browser: Window, url: URL) {
  if (url.origin !== browser.location.origin || url.pathname !== browser.location.pathname) return;
  const state = browser.history.state;
  const write = readingWrites.get(browser.history);
  if (write) return write('replace', state, url);
  browser.history.replaceState(state, '', url);
}
