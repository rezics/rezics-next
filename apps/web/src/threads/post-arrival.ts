/** Browser history can restore a scroll offset after the reader has already focused the reply. */
export function beginPostArrival(view: Window, post: string) {
  const { document } = view;
  const href = view.location.href;
  const entry = view.history.state?.__TSR_key;
  const owner = new AbortController();
  const { signal } = owner;
  let frame: number | undefined;
  function release() {
    owner.abort();
    if (frame !== undefined) view.cancelAnimationFrame(frame);
  }
  for (const event of [
    'pointerdown',
    'touchstart',
    'wheel',
    'keydown',
    'beforeinput',
    'click',
    'pagehide',
    'hashchange',
    'popstate',
  ])
    view.addEventListener(event, release, { capture: true, passive: true, signal });

  function place(target: HTMLElement, admitted: () => boolean) {
    const fragment = `post-${post}`;
    const values = new URLSearchParams(view.location.search).getAll('post');
    if (values.length !== 1 || values[0] !== post || view.location.hash !== '#' + fragment) return release();
    const current = () =>
      !signal.aborted &&
      view.location.href === href &&
      view.history.state?.__TSR_key === entry &&
      admitted() &&
      target.isConnected &&
      target.id === fragment &&
      document.getElementById(fragment) === target &&
      !target.closest('[inert], [hidden], [aria-hidden="true"]');
    const active = document.activeElement;
    if (!current() || (active && active !== target && active !== document.body && active !== document.documentElement))
      return release();
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
    target.focus({ preventScroll: true });

    // Check once after painting and once after a later native restore. Never
    // move focus a second time or chase a reader who has scrolled away.
    function verify() {
      if (signal.aborted || frame !== undefined) return;
      frame = view.requestAnimationFrame(() => {
        frame = undefined;
        if (!current() || document.activeElement !== target) return release();
        const rect = target.getBoundingClientRect();
        if (rect.height && (rect.bottom <= 0 || rect.top >= view.innerHeight))
          target.scrollIntoView({ block: 'start', behavior: 'instant' });
        if (document.readyState === 'complete') release();
      });
    }
    if (document.readyState !== 'complete') view.addEventListener('pageshow', verify, { once: true, signal });
    verify();
  }
  return { place, release };
}
