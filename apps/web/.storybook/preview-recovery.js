// An incomplete static preview cannot depend on Storybook or its styles for recovery.
(() => {
  const entry = new URL(location.href);
  if (!entry.searchParams.has('id')) return;
  const directory = new URL('./assets/', entry).href;
  const key = 'rezics-storybook-preview-reload';
  const bootstrap = /^iframe-[\w-]+\.js$/;

  function previewModule(root) {
    for (const script of root.querySelectorAll('script[type="module"][src]')) {
      const asset = new URL(script.getAttribute('src'), entry);
      if (asset.href.startsWith(directory) && bootstrap.test(asset.href.slice(directory.length))) return asset.href;
    }
  }

  // A published entry can be a one-line import. Check its runtime and styles without fetching hundreds of preloads.
  async function ready(address, current, missing) {
    const options = { cache: 'no-store', signal: AbortSignal.timeout(5000) };
    const response = await fetch(address, options);
    if (!response.ok) return false;
    const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
    const available = previewModule(fresh);
    if (!available) return false;
    const assets = new Set([available]);
    for (const link of fresh.querySelectorAll('link[rel="modulepreload"],link[rel="stylesheet"]')) {
      const href = new URL(link.getAttribute('href'), entry).href;
      if (href.startsWith(directory) && (link.rel === 'stylesheet' || bootstrap.test(href.slice(directory.length)))) {
        assets.add(href);
      }
    }
    if (current === available) {
      if (missing) assets.add(missing);
      if (missingPreload) assets.add(missingPreload);
    }
    const checks = await Promise.all(
      Array.from(assets, async (url) => {
        const result = await fetch(url, { ...options, method: 'HEAD' });
        const type = url.endsWith('.css') ? /text\/css/i : /javascript/i;
        return result.ok && type.test(result.headers.get('content-type'));
      }),
    );
    return checks.every(Boolean);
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
      action(active ? 'Reload preview' : 'Try again', () => location.reload(), active);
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
  let missingPreload;
  async function recover(missing) {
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
      for (const delay of [500, 1500, 3500, 7500, 12000]) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (addressOfPreview() !== address || active()) return;
        try {
          if (!(await ready(address, current, missing))) continue;
        } catch {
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
    if (url?.startsWith(directory) && /\.(js|css)$/.test(url)) void recover(url);
  });
  addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLLinkElement && target.href.startsWith(directory)) {
        if (target.rel === 'modulepreload') missingPreload ??= target.href;
        if (target.rel === 'stylesheet' && target.href.endsWith('.css')) void recover(target.href);
      }
      if (target instanceof HTMLScriptElement && target.src === previewModule(document)) void recover();
    },
    true,
  );
})();
