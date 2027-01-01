// An incomplete static preview cannot depend on Storybook or its styles for recovery.
(() => {
  const entry = new URL(location.href);
  if (!entry.searchParams.has('id')) return;
  const directory = new URL('./assets/', entry).href;
  const key = 'rezics-storybook-preview-reload';
  const failed = new Set();
  const pending = new Map();
  let selectedAt = 0;
  const previewAsset = (url) => url?.startsWith(directory) && /\.(js|css)$/.test(url);
  const bootstrap = /^iframe-[\w-]+\.js$/;

  // A failed static import can be missing from both Vite's message and the browser's finite timing buffer.
  if (typeof PerformanceObserver === 'function') {
    new PerformanceObserver((entries) => {
      for (const asset of entries.getEntries()) {
        if (asset.startTime < selectedAt) continue;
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

  // A changed preview can reuse a failed lazy chunk without mentioning it in its preload links.
  let inventory;
  async function reusedAssets(fresh, options) {
    const identity = fresh.querySelector('script[data-rezics-preview]')?.dataset.rezicsPreview;
    if (!identity) return;
    if (inventory?.identity !== identity) {
      const response = await fetch(new URL(`preview-assets-${identity}.json`, entry), options);
      if (!response.ok) return;
      inventory = { identity, files: new Set(await response.json()) };
    }
    return inventory.files;
  }

  async function availableAsset(url, signal) {
    // A HEAD can hit a different publication from the one that supplied the body. Reuse a good
    // immutable body, or replace a cached error before spending the one automatic reload.
    const type = url.endsWith('.css') ? /text\/css/i : /javascript/i;
    const usable = (response) => response.ok && type.test(response.headers.get('content-type'));
    let result;
    if (!failed.has(url)) result = await fetch(url, { signal, cache: 'force-cache' });
    if (!result || !usable(result)) result = await fetch(url, { signal, cache: 'reload' });
    if (!usable(result) || !(await result.arrayBuffer()).byteLength) return false;
    failed.delete(url);
    return true;
  }

  async function readyModule(address, current) {
    const options = { cache: 'no-store', signal: AbortSignal.any([visit.signal, AbortSignal.timeout(5000)]) };
    const response = await fetch(address, options);
    if (!response.ok) return false;
    const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
    const available = previewModule(fresh);
    if (!available) return false;
    const assets = new Set([available]);
    for (const link of fresh.querySelectorAll('link[rel="modulepreload"],link[rel="stylesheet"]')) {
      const href = new URL(link.getAttribute('href'), entry).href;
      if (!href.startsWith(directory)) continue;
      if (link.rel === 'stylesheet' || bootstrap.test(href.slice(directory.length)) || failed.has(href))
        assets.add(href);
    }
    const known = new Set(failed);
    if (current === available) {
      for (const url of known) assets.add(url);
    } else if ([...known].some((url) => url !== current && !assets.has(url))) {
      const files = await reusedAssets(fresh, options);
      if (!files?.has(available.slice(directory.length))) return false;
      for (const url of known) {
        if (files.has(url.slice(directory.length))) assets.add(url);
      }
    }

    // A slow or missing early batch must not starve the remaining repairs.
    const urls = [...assets];
    let ready = true;
    for (let i = 0; i < urls.length; i += 8) {
      const checks = await Promise.all(urls.slice(i, i + 8).map((url) => availableAsset(url, options.signal)));
      if (!checks.every(Boolean)) ready = false;
    }
    // Imports can still fail while we wait for the last batch.
    if (!ready || [...failed].some((url) => !known.has(url) || assets.has(url))) return false;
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
          const button = event.currentTarget;
          const interaction = interactions;
          button.disabled = true;
          // Restore cached misses even when storage was blocked or the automatic attempt expired.
          await readyModule(address, previewModule(document)).catch(() => false);
          if (notice !== currentNotice || addressOfPreview() !== address) return;
          // The user may have resumed editing while a manual retry was checking the network.
          if (interactions === interaction) location.reload();
          else button.disabled = false;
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

  // Storybook reuses the frame and calls replaceState, which does not fire popstate.
  let storyId = entry.searchParams.get('id');
  let viewMode = entry.searchParams.get('viewMode') || 'story';
  let visit = new AbortController();
  let checking = false;
  let interactions = 0;
  document.currentScript.addEventListener('rezics:story-selected', ({ detail }) => {
    if (storyId === detail.storyId && viewMode === detail.viewMode) return;
    storyId = detail.storyId;
    viewMode = detail.viewMode;
    selectedAt = performance.now();
    visit.abort();
    visit = new AbortController();
    checking = false;
    interactions = 0;
    pending.clear();
    failed.clear();
    clear();
  });
  addEventListener('popstate', clear);
  addEventListener('hashchange', clear);
  for (const event of ['pointerdown', 'keydown', 'input']) {
    addEventListener(
      event,
      (event) => {
        if (event.isTrusted) interactions++;
      },
      true,
    );
  }

  async function recover(missing, wasVisible = false) {
    if (missing) failed.add(missing);
    const address = addressOfPreview();
    const current = previewModule(document);
    if (checking || !current) return;
    checking = true;
    const { signal } = visit;
    const changed = () => signal.aborted || addressOfPreview() !== address;
    let navigating = false;
    const active = () => wasVisible || interactions > 0 || document.body?.classList.contains('sb-show-main');
    try {
      if (!document.body) await new Promise((resolve) => addEventListener('DOMContentLoaded', resolve, { once: true }));
      if (changed()) return;
      const previous = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (active() || (previous?.entry === address && Date.now() - previous.at < 60000)) return;
      showStatus(true, false);
      // Cap the backoff during rollout. Reserve one confirmation for a candidate that first
      // becomes usable on the last check, without extending the search on further changes.
      const deadline = performance.now() + 30000;
      let candidate = current;
      for (let attempt = 0; attempt <= 10; attempt++) {
        const confirming = attempt > 0 && candidate;
        const last = attempt === 10 || performance.now() >= deadline;
        if (last && !confirming) break;
        const delay = confirming ? 1500 : Math.min(500 + attempt * 1000, 4000);
        const wait = AbortSignal.any([signal, AbortSignal.timeout(delay)]);
        await new Promise((resolve) => wait.addEventListener('abort', resolve, { once: true }));
        if (changed() || active()) return;
        const available = await readyModule(address, current).catch(() => false);
        if (changed() || active()) return;
        // A failed check breaks the streak even if the next response matches the original HTML.
        if (!available || available !== candidate) {
          if (last) break;
          candidate = available;
          continue;
        }
        sessionStorage.setItem(key, JSON.stringify({ entry: address, at: Date.now() }));
        navigating = true;
        location.reload();
        return;
      }
    } catch {
      // No automatic navigation without a working loop guard.
    } finally {
      if (!signal.aborted) {
        checking = false;
        if (addressOfPreview() !== address) clear();
        else if (!navigating) showStatus(false, active());
      }
    }
  }

  function failedImport(error) {
    // Vite also reports exceptions thrown by successfully downloaded modules. Leave those to Storybook.
    return error?.message?.match(
      /(?:Failed to fetch dynamically imported module: |error loading dynamically imported module: |Unable to preload CSS for )(\S+)$/i,
    )?.[1];
  }

  // Vite reports an import before Storybook can discard its superseded render. Give the
  // rejection one turn to propagate. A stylesheet can also report a link error first.
  function queueRecovery(url, cause) {
    const visible = document.body?.classList.contains('sb-show-main');
    pending.set(url, cause);
    setTimeout(() => {
      if (pending.get(url) !== cause) return;
      pending.delete(url);
      void recover(url, visible);
    }, 0);
  }

  document.currentScript.addEventListener('rezics:story-discarded', ({ detail }) => {
    const url = failedImport(detail);
    if (url && pending.get(url) === detail) {
      pending.delete(url);
      failed.delete(url);
    }
  });
  addEventListener('vite:preloadError', ({ payload }) => {
    const url = failedImport(payload);
    if (previewAsset(url)) queueRecovery(url, payload);
  });
  addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLLinkElement && previewAsset(target.href)) {
        if (target.rel === 'modulepreload') failed.add(target.href);
        if (target.rel === 'stylesheet' && target.href.endsWith('.css')) queueRecovery(target.href, target);
      }
      if (target instanceof HTMLScriptElement && target.src === previewModule(document)) void recover(target.src);
    },
    true,
  );
})();
