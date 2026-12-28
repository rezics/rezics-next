// Read the manager at activation time. Its toolbar may have changed since the guide
// mounted. A preview on another development origin can only read its own query.
function keepToolbar(event: MouseEvent) {
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || !link.closest('.sbdocs, [data-catalogue-links]')) return;
  const url = new URL(link.href);
  const path = url.searchParams.get('path');
  if (!path || !/^\/(story|docs)\//.test(path)) return;
  const manager = window.frameElement ? window.parent : window;
  if (url.origin !== location.origin && url.origin !== manager.location.origin) return;
  // A Markdown ?path link resolves against iframe.html. Open the manager instead.
  if (url.origin === location.origin && url.pathname === location.pathname) {
    url.pathname = new URL('./', location.href).pathname;
  }
  if (!link.target) link.target = '_parent';
  const globals = new URLSearchParams(manager.location.search).get('globals');
  if (globals) url.searchParams.set('globals', globals);
  else url.searchParams.delete('globals');
  link.href = url.href;
  if (
    event.type === 'click' &&
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.altKey &&
    link.target === '_parent' &&
    link.closest('[data-catalogue-links]')
  ) {
    // Storybook rewrites history.state. Scope this small return hint to the current tab and entry.
    // The same destination can appear under multiple tasks.
    const key = returnKey(manager);
    if (key) {
      try {
        const query = link
          .closest('[data-catalogue-guide]')
          ?.querySelector<HTMLInputElement>('[data-catalogue-filter]')?.value;
        const occurrence = linksTo(path).indexOf(link);
        sessionStorage.setItem(key, JSON.stringify({ path, occurrence, query }));
      } catch {
        // Storage can be disabled in embedded previews.
      }
    }
  }
}

function returnKey(manager: Window) {
  const navigation = (manager as Window & { navigation?: { currentEntry?: { key: string } } }).navigation;
  const key = navigation?.currentEntry?.key;
  return key && 'rezics:catalogue:' + key + ':' + new URLSearchParams(manager.location.search).get('path');
}

function linksTo(path: string) {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-catalogue-links] a[href]')).filter(
    (link) => new URL(link.href).searchParams.get('path') === path,
  );
}

function catalogueReturn() {
  if (typeof window === 'undefined' || !window.frameElement) return;
  const key = returnKey(window.parent);
  if (!key) return;
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    return;
  }
  if (typeof saved?.path !== 'string' || !Number.isInteger(saved.occurrence)) return;
  return { path: saved.path, occurrence: saved.occurrence, query: typeof saved.query === 'string' ? saved.query : '' };
}

// A filtered directory needs its query before React can mount the link we are returning to.
export function catalogueQuery(): string {
  return catalogueReturn()?.query ?? '';
}

export function restoreCatalogueLink(guide: HTMLElement | null, filter?: (query: string) => void) {
  if (!guide) return;
  const saved = catalogueReturn();
  if (!saved) return;
  const link = linksTo(saved.path)[saved.occurrence];
  if (!link || !guide.contains(link)) return;
  if (saved.query) filter?.(saved.query);
  if (link.closest('[hidden]')) return;
  const task = link.closest<HTMLDetailsElement>('details[data-journey]');
  if (task) task.open = true;
  link.focus({ preventScroll: true });
  link.scrollIntoView({ block: 'center' });
}

export function catalogueLinks() {
  const controller = new AbortController();
  for (const type of ['click', 'auxclick', 'contextmenu'] as const) {
    document.addEventListener(type, keepToolbar, { capture: true, signal: controller.signal });
  }
  return () => controller.abort();
}
