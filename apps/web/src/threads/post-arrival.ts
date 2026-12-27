import type { AnyRouter } from '@tanstack/react-router';

/** Browser history can restore a scroll offset after the reader has already focused the reply. */
export function beginPostArrival(view: Window, post: string, history?: AnyRouter['history']) {
  const { document } = view;
  const href = view.location.href;
  const entry = view.history.state?.__TSR_key;
  // Embedded readers have their own routed history. Retire on either a route or a document change.
  const route = history?.location;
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

  function place(container: HTMLElement, admitted: () => boolean, target: HTMLElement = container) {
    const fragment = `post-${post}`;
    const location = route ?? view.location;
    const values = new URLSearchParams(location.search).getAll('post');
    if (values.length !== 1 || values[0] !== post || location.hash !== '#' + fragment) return release();
    const current = () =>
      !signal.aborted &&
      view.location.href === href &&
      view.history.state?.__TSR_key === entry &&
      (!route ||
        (history?.location.href === route.href && history.location.state.__TSR_key === route.state.__TSR_key)) &&
      admitted() &&
      target.isConnected &&
      container.id === fragment &&
      document.getElementById(fragment) === container &&
      container.contains(target) &&
      !target.closest('[inert], [hidden], [aria-hidden="true"]');
    const active = document.activeElement;
    // A route retry can focus the shell's main landmark before this post is admitted.
    if (
      !current() ||
      (active &&
        active !== target &&
        active !== container &&
        active !== document.body &&
        active !== document.documentElement &&
        active !== target.closest('main#main-content'))
    )
      return release();
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
    target.focus({ preventScroll: true });

    // The subject header can finish laying out a frame after the post receives focus.
    // Keep a partially displaced last reply above the composer. Do not take focus again.
    const placedTop = target.getBoundingClientRect().top;
    let painted = false;
    function verify() {
      if (signal.aborted || frame !== undefined) return;
      frame = view.requestAnimationFrame(() => {
        frame = undefined;
        if (!current() || document.activeElement !== target) return release();
        const rect = target.getBoundingClientRect();
        if (rect.height && (rect.bottom <= 0 || rect.top >= view.innerHeight || rect.top > placedTop + 1))
          target.scrollIntoView({ block: 'start', behavior: 'instant' });
        if (!painted) {
          painted = true;
          verify();
        } else if (document.readyState === 'complete') release();
      });
    }
    if (document.readyState !== 'complete') view.addEventListener('pageshow', verify, { once: true, signal });
    verify();
  }
  return { place, release };
}
