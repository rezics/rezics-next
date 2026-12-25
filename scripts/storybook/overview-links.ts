// Read the manager at activation time. Its toolbar may have changed since the guide
// mounted. A preview on another development origin can only read its own query.
function keepToolbar(event: Event) {
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || !link.closest('.sbdocs, [data-catalogue-links]')) return;
  const url = new URL(link.href);
  if (!/^\/(story|docs)\//.test(url.searchParams.get('path') ?? '')) return;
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
}

export function catalogueLinks() {
  const controller = new AbortController();
  for (const type of ['click', 'auxclick', 'contextmenu']) {
    document.addEventListener(type, keepToolbar, { capture: true, signal: controller.signal });
  }
  return () => controller.abort();
}
