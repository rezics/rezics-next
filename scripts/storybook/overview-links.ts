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
    // Storybook rewrites history.state when it mounts. Keep only the destination
    // path, scoped to this tab and this directory visit.
    const key = returnKey(manager);
    if (key) {
      try {
        sessionStorage.setItem(key, path);
      } catch {
        // Storage can be disabled in embedded previews.
      }
    }
  }
}

function returnKey(manager: Window) {
  const navigation = (manager as Window & { navigation?: { currentEntry?: { key: string } } }).navigation;
  const key = navigation?.currentEntry?.key;
  return key && 'rezics:catalogue:' + key;
}

export function restoreCatalogueLink(nav: HTMLElement | null) {
  if (!nav || !window.frameElement) return;
  const key = returnKey(window.parent);
  if (!key) return;
  let target: string | null;
  try {
    target = sessionStorage.getItem(key);
  } catch {
    return;
  }
  if (!target) return;
  for (const link of nav.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (new URL(link.href).searchParams.get('path') !== target) continue;
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: 'center' });
    break;
  }
}

export function catalogueLinks() {
  const controller = new AbortController();
  for (const type of ['click', 'auxclick', 'contextmenu'] as const) {
    document.addEventListener(type, keepToolbar, { capture: true, signal: controller.signal });
  }
  return () => controller.abort();
}
