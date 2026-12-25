// An incomplete static preview cannot depend on Storybook or its styles for recovery.
(() => {
  const entry = new URL(location.href);
  if (!entry.searchParams.has('id')) return;
  const directory = new URL('./assets/', entry).href;
  const key = 'rezics-storybook-preview-reload';
  const failed = new Set();
  const previewAsset = (url) => url?.startsWith(directory) && /\.(js|css)$/.test(url);
  const bootstrap = /^iframe-[\w-]+\.js$/;

  // A failed static import can be missing from both Vite's message and the browser's finite timing buffer.
  if (typeof PerformanceObserver === 'function') {
    new PerformanceObserver((entries) => {
      for (const asset of entries.getEntries()) {
        if (asset.initiatorType === 'script' && asset.responseStatus >= 400 && previewAsset(asset.name)) {
          failed.add(asset.name);
        }
      }
    }).observe({ entryTypes: ['resource'] });
  }

  function previewModule(root) {
    for (const script of root.querySelectorAll('script[type="module"][src]')) {
      const asset = new URL(script.getAttribute('src'), entry);
      if (asset.href.startsWith(directory) && bootstrap.test(asset.href.slice(directory.length))) return asset.href;
    }
  }

  // A published entry can be a one-line import. Check its runtime and styles without fetching hundreds of preloads.
  async function readyModule(address, current) {
    const options = { cache: 'no-store', signal: AbortSignal.timeout(5000) };
    const response = await fetch(address, options);
    if (!response.ok) return false;
    const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
    const available = previewModule(fresh);
    if (!available) return false;
    const assets = new Set([available]);
    for (const link of fresh.querySelectorAll('link[rel="modulepreload"],link[rel="stylesheet"]')) {
      const href = new URL(link.getAttribute('href'), entry).href;
      if (!href.startsWith(directory)) continue;
      // A new publication can reuse a preload whose immutable 404 is still cached.
      if (link.rel === 'stylesheet' || bootstrap.test(href.slice(directory.length)) || failed.has(href)) assets.add(href);
    }
    if (current === available) {
      for (const url of failed) assets.add(url);
    }
    async function availableAsset(url) {
      // Static cache headers can cover a 404. HEAD cannot replace a stale response in the browser.
      const refresh = failed.has(url);
      const result = await fetch(url, refresh ? { ...options, cache: 'reload' } : { ...options, method: 'HEAD' });
      const type = url.endsWith('.css') ? /text\/css/i : /javascript/i;
      if (!result.ok || !type.test(result.headers.get('content-type'))) return false;
      if (refresh) {
        if (!(await result.arrayBuffer()).byteLength) return false;
        // Keep a slow rollout moving across bounded attempts. This immutable response is now cached.
        failed.delete(url);
      }
      return true;
    }
    // Keep concurrent probes bounded during a partial rollout.
    const urls = [...assets];
    for (let i = 0; i < urls.length; i += 8) {
      const checks = await Promise.all(urls.slice(i, i + 8).map(availableAsset));
      if (!checks.every(Boolean)) return false;
    }
    if (current === available && failed.size) return false;
    return available;
  }

  let notice;
  function showStatus(waiting, active) {
    if (!notice) {
      notice = document.createElement('div');
      notice.setAttribute('role', 'status');
      document.body.prepend(notice);
    }
    notice.style.cssText =
      'position:fixed; z-index:2147483647; inset:0; display:flex; flex-wrap:wrap; align-content:center; justify-content:center; align-items:center; gap:12px; padding:16px; font:16px/1.5 system-ui; text-align:center; color-scheme:light dark; color:CanvasText; background:Canvas;' +
      (active ? 'top:auto; box-shadow:0 -2px 12px #0002' : 'flex-direction:column');
    notice.textContent = waiting
      ? 'Reconnecting to this preview…'
      : active
        ? 'Part of this preview couldn’t load. Reloading will reset your changes.'
        : 'The preview couldn’t load.';
    function action(label, onClick, secondary = false) {
      const button = document.createElement('button');
      button.textContent = label;
      button.style.cssText =
        'padding:.65rem 1.2rem; font:inherit; cursor:pointer; background:CanvasText; color:Canvas; border:0; border-radius:2rem';
      if (secondary) {
        button.style.background = 'transparent';
        button.style.color = 'CanvasText';
        button.style.border = '1px solid';
      }
      button.onclick = onClick;
      notice.append(button);
    }
    if (!waiting) {
      const focus = document.activeElement;
      if (active)
        action('Dismiss', () => {
          clear();
          if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true });
        });
      const currentNotice = notice;
      action(
        active ? 'Reload preview' : 'Try again',
        async (event) => {
          const address = addressOfPreview();
          event.currentTarget.disabled = true;
          // Restore cached misses even when storage was blocked or the automatic attempt expired.
          await readyModule(address, previewModule(document)).catch(() => false);
          if (notice === currentNotice && addressOfPreview() === address) location.reload();
        },
        active,
      );
    }
  }

  function clear() {
    notice?.remove();
    notice = undefined;
  }

  // Storybook normalizes globals while the entry script runs, including ":" to "%3A".
  function addressOfPreview() {
    const url = new URL(location.href);
    url.search = url.searchParams.toString();
    return url.href;
  }

  // A reused preview frame can change stories without a new document.
  addEventListener('popstate', clear);
  addEventListener('hashchange', clear);
  let interacted = false;
  for (const event of ['pointerdown', 'keydown', 'input']) {
    addEventListener(
      event,
      (event) => {
        if (event.isTrusted) interacted = true;
      },
      true,
    );
  }

  let checking = false;
  async function recover(missing) {
    if (missing) failed.add(missing);
    const address = addressOfPreview();
    const current = previewModule(document);
    if (checking || !current) return;
    checking = true;
    let navigating = false;
    const running = document.body?.classList.contains('sb-show-main');
    const active = () => interacted || running;
    try {
      if (!document.body) await new Promise((resolve) => addEventListener('DOMContentLoaded', resolve, { once: true }));
      const previous = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (active() || (previous?.entry === address && Date.now() - previous.at < 60000)) return;
      showStatus(true, false);
      let candidate = current;
      for (const delay of [500, 1500, 3500, 7500, 12000]) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (addressOfPreview() !== address || active()) return;
        const available = await readyModule(address, current).catch(() => false);
        // During propagation the next navigation can switch back to the broken publication.
        // Spend the one automatic reload only after two matching observations.
        if (!available || available !== candidate) {
          candidate = available || current;
          continue;
        }
        if (addressOfPreview() !== address || active()) return;
        sessionStorage.setItem(key, JSON.stringify({ entry: address, at: Date.now() }));
        navigating = true;
        location.reload();
        return;
      }
    } catch {
      // No automatic navigation without a working loop guard.
    } finally {
      checking = false;
      if (addressOfPreview() !== address) clear();
      else if (!navigating) showStatus(false, active());
    }
  }

  addEventListener('vite:preloadError', ({ payload }) => {
    // Vite also reports exceptions thrown by successfully downloaded modules. Leave those to Storybook.
    const url = payload?.message?.match(
      /(?:Failed to fetch dynamically imported module: |error loading dynamically imported module: |Unable to preload CSS for )(\S+)$/i,
    )?.[1];
    if (previewAsset(url)) void recover(url);
  });
  addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLLinkElement && previewAsset(target.href)) {
        if (target.rel === 'modulepreload') failed.add(target.href);
        if (target.rel === 'stylesheet' && target.href.endsWith('.css')) void recover(target.href);
      }
      if (target instanceof HTMLScriptElement && target.src === previewModule(document)) void recover(target.src);
    },
    true,
  );
})();
