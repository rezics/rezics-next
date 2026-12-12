// Only an already disclosed, unambiguous public post gets this nonce-bearing parser script.
// The fragment never reaches the server. Keep the locator as DOM data, never executable input.
export const nativePostArrival = String.raw`(() => {
  const script = document.currentScript;
  const id = script.dataset.reply;
  const hash = '#post-' + id;
  const address = location.href;
  if (!id || location.hash !== hash || new URLSearchParams(location.search).get('post') !== id) return;
  const owner = new AbortController();
  const signal = owner.signal;
  script.takePostArrival = () => {
    const untouched = !signal.aborted;
    owner.abort();
    return untouched;
  };
  const stop = () => owner.abort();
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'beforeinput', 'click', 'pagehide', 'hashchange'])
    addEventListener(type, stop, { signal, capture: true, passive: true });
  const place = () => {
    if (signal.aborted || !script.isConnected || location.href !== address) return;
    const target = document.getElementById(hash.slice(1));
    if (!target || !script.parentElement?.contains(target) ||
        !target.matches('[data-slot="post-reading-frame"]') ||
        target.closest('[hidden],[inert],[aria-hidden="true"]')) return;
    const active = document.activeElement;
    if (active !== document.body && active !== document.documentElement && active !== target) return;
    const rect = target.getBoundingClientRect();
    if (!rect.height) return;
    if (active !== target || rect.bottom <= 0 || rect.top >= innerHeight)
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    if (active !== target) target.focus({ preventScroll: true });
  };
  // The parser can reach the end of the document before the application module runs.
  document.addEventListener('readystatechange', place, { once: true, signal });
  addEventListener('pageshow', () => requestAnimationFrame(place), { once: true, signal });
})();`;

export type ArrivalScript = HTMLScriptElement & { takePostArrival?: () => boolean };

/** Own only this address, until first input or departure. A restored scroll offset may be
 * applied after the initial focus. Inspect once after rendering and once after a later load. */
export function beginPostArrival(view: Window, post: string, script: ArrivalScript | null) {
  const owner = new AbortController();
  const { signal } = owner;
  const address = view.location.href;
  const key = view.history.state?.__TSR_key;
  let frame: number | undefined;
  function release() {
    owner.abort();
    if (frame !== undefined) view.cancelAnimationFrame(frame);
  }
  if (script?.takePostArrival?.() === false) release();
  if (script) delete script.takePostArrival;
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'beforeinput', 'click', 'pagehide', 'hashchange', 'popstate'])
    view.addEventListener(type, release, { signal, capture: true, passive: true });
  function current() {
    return (
      !signal.aborted &&
      address === view.location.href &&
      key === view.history.state?.__TSR_key &&
      view.location.hash === `#post-${post}` &&
      new URLSearchParams(view.location.search).get('post') === post
    );
  }
  function verify(target: HTMLElement, admitted: () => boolean) {
    function observe() {
      if (frame !== undefined || !current()) return;
      frame = view.requestAnimationFrame(() => {
        frame = undefined;
        if (!current() || !admitted() || !target.isConnected || target.closest('[hidden],[inert],[aria-hidden="true"]'))
          return release();
        const active = view.document.activeElement;
        if (active !== target && active !== view.document.body && active !== view.document.documentElement)
          return release();
        const rect = target.getBoundingClientRect();
        if (rect.height && (rect.bottom <= 0 || rect.top >= view.innerHeight))
          target.scrollIntoView({ block: 'start', behavior: 'instant' });
        if (rect.height && active !== target) target.focus({ preventScroll: true });
        if (view.document.readyState === 'complete') release();
      });
    }
    if (view.document.readyState !== 'complete')
      view.addEventListener('pageshow', observe, { once: true, signal });
    observe();
  }
  return { current, release, verify };
}
