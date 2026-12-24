// Run before the static preview module. A failed module graph cannot render Storybook's own error UI.
(() => {
  const entry = new URL(location.href);
  if (!entry.searchParams.has('id')) return;
  const directory = new URL('./assets/', entry).href;
  const key = 'rezics-storybook-preview-reload';

  function previewModule(root) {
    for (const script of root.querySelectorAll('script[type="module"][src]')) {
      const asset = new URL(script.getAttribute('src'), entry);
      if (asset.href.startsWith(directory) && /^iframe-[\w-]+\.js$/.test(asset.href.slice(directory.length))) {
        return asset.href;
      }
    }
  }

  let notice;
  function showStatus(waiting) {
    if (!document.body) {
      addEventListener('DOMContentLoaded', () => showStatus(waiting), { once: true });
      return;
    }
    if (!notice) {
      notice = document.createElement('div');
      notice.setAttribute('role', 'status');
      notice.style.cssText =
        'padding: 2rem 1rem; font: 16px/1.5 system-ui; text-align: center; color: CanvasText; background: Canvas';
      document.body.prepend(notice);
    }
    notice.textContent = waiting ? 'Reconnecting to this preview…' : 'The preview couldn’t load.';
    if (!waiting) {
      const button = document.createElement('button');
      button.textContent = 'Try again';
      button.style.cssText =
        'display: block; margin: 1rem auto; padding: .6rem 1.2rem; font: inherit; cursor: pointer; background: CanvasText; color: Canvas; border: 0; border-radius: 2rem';
      button.onclick = () => location.reload();
      notice.append(button);
    }
  }

  let checking = false;
  let missingDependency;
  async function recover(startup) {
    const current = previewModule(document);
    const address = location.href;
    if (checking || !current) return;
    checking = true;
    let navigating = false;
    try {
      const previous = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (previous?.entry === address && Date.now() - previous.at < 60000) return;
      if (startup) showStatus(true);
      for (const delay of startup ? [500, 1500, 3500, 7500, 12000] : [0]) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        if (location.href !== address) return;
        try {
          const options = { cache: 'reload', signal: AbortSignal.timeout(5000) };
          const response = await fetch(address, options);
          if (!response.ok) continue;
          const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
          const available = previewModule(fresh);
          if (!available || (!startup && current === available)) return;
          // New HTML can reach the edge before its modules. Probe a failed dependency when the graph is unchanged.
          const probe = await fetch((current === available && missingDependency) || available, options);
          if (!probe.ok || !/javascript/i.test(probe.headers.get('content-type'))) continue;
          await probe.arrayBuffer();
        } catch {
          continue;
        }
        if (location.href !== address) return;
        sessionStorage.setItem(key, JSON.stringify({ entry: address, at: Date.now() }));
        navigating = true;
        location.reload();
        return;
      }
    } catch {
      // No automatic navigation without a working loop guard.
    } finally {
      checking = false;
      if (startup && !navigating && location.href === address) showStatus(false);
    }
  }

  addEventListener('vite:preloadError', () => void recover(false));
  addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLLinkElement && target.rel === 'modulepreload' && target.href.startsWith(directory)) {
        missingDependency ??= target.href;
      }
      if (target instanceof HTMLScriptElement && target.src === previewModule(document)) void recover(true);
    },
    true,
  );
})();
