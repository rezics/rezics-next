import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown, LoaderCircle } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';

const pullThreshold = 64;

// The stretched link covers the whole article. Keep normal taps on it, but let a vertical drag
// start there. Editors, controls and independently scrolling previews own their gestures.
function canPull(target: EventTarget | null, region: HTMLElement) {
  if (!(target instanceof Element) || !region.contains(target)) return false;
  if (
    target.closest(
      'button,input,textarea,select,summary,video,audio,dialog,[contenteditable],[inert],' +
        '[role="button"],[role="dialog"],[role="slider"],[role="tablist"]',
    )
  )
    return false;
  for (let el: Element | null = target; el && el !== region; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth) continue;
    const style = getComputedStyle(el);
    if (
      (el.scrollHeight > el.clientHeight && /auto|scroll/.test(style.overflowY)) ||
      (el.scrollWidth > el.clientWidth && /auto|scroll/.test(style.overflowX))
    )
      return false;
  }
  return true;
}

type Props = {
  root: RefObject<HTMLElement | null>;
  busy: boolean;
  repeatableTab?: boolean;
  onRefresh: () => void;
};

export function PullToRefresh({ root, busy, repeatableTab, onRefresh }: Props) {
  const [hint, setHint] = useState<'pull' | 'release' | 'loading'>();
  const refresh = useEffectEvent(() => {
    if (!busy) onRefresh();
  });
  useEffect(() => {
    const region = root.current;
    if (!region || busy) return;
    setHint(undefined);
    let origin: Touch | undefined;
    let pulling = false;
    const cancel = () => {
      region.removeEventListener('touchmove', move);
      origin = undefined;
      if (pulling) setHint(undefined);
      pulling = false;
    };
    const start = (event: TouchEvent) => {
      cancel();
      if (event.defaultPrevented || event.touches.length !== 1 || window.scrollY !== 0 || document.hidden) return;
      if (region.closest('[aria-hidden="true"]') || !canPull(event.target, region)) return;
      origin = event.touches[0];
      // Leave the normal scrolling path free of blocking listeners.
      region.addEventListener('touchmove', move, { passive: false });
    };
    function distance(point: Touch | undefined) {
      if (!origin || !point || point.identifier !== origin.identifier || window.scrollY !== 0 || document.hidden)
        return 0;
      const dy = point.clientY - origin.clientY;
      return dy > Math.abs(point.clientX - origin.clientX) ? dy : 0;
    }
    function move(event: TouchEvent) {
      if (!origin) return;
      const dy = distance(event.touches[0]);
      if (!dy || event.touches.length !== 1 || event.defaultPrevented || !event.cancelable) return cancel();
      // Only claim a downward pull that began at the top. Preserve ordinary scrolling and pinch zoom.
      event.preventDefault();
      pulling = true;
      setHint(dy >= pullThreshold ? 'release' : 'pull');
    }
    const end = (event: TouchEvent) => {
      const released =
        pulling &&
        !event.defaultPrevented &&
        !event.touches.length &&
        distance(event.changedTouches[0]) >= pullThreshold;
      cancel();
      if (!released || region.closest('[inert],[aria-hidden="true"]')) return;
      if (event.cancelable) event.preventDefault();
      setHint('loading');
      refresh();
    };
    region.addEventListener('touchstart', start, { passive: true });
    region.addEventListener('touchend', end);
    region.addEventListener('touchcancel', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      region.removeEventListener('touchstart', start);
      region.removeEventListener('touchmove', move);
      region.removeEventListener('touchend', end);
      region.removeEventListener('touchcancel', cancel);
      document.removeEventListener('visibilitychange', cancel);
    };
  }, [root, busy]);

  const showHint = busy ? hint === 'loading' : hint === 'pull' || hint === 'release';
  return (
    <>
      {!repeatableTab && (
        <Button
          type="button"
          className="sr-only focus:not-sr-only focus:fixed focus:inset-x-0 focus:top-[calc(var(--shell-header-height,4rem)+0.5rem)] focus:z-30 focus:mx-auto focus:w-fit focus:px-4"
          aria-disabled={busy}
          onClick={() => {
            if (!busy) onRefresh();
          }}
        >
          {m.feeds_reading_refresh()}
        </Button>
      )}
      {showHint && (
        <div
          role="status"
          className="pointer-events-none absolute inset-x-0 z-10 mx-auto flex w-fit max-w-[calc(100%-1rem)] items-center gap-2 rounded-full bg-background px-3 py-2 text-sm shadow-md ring-1 ring-border"
        >
          {busy ? (
            <LoaderCircle aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
          ) : (
            <ArrowDown aria-hidden className={hint === 'release' ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'} />
          )}
          {busy ? m.home_feed_loading() : hint === 'release' ? m.feeds_reading_release() : m.feeds_reading_pull()}
        </div>
      )}
    </>
  );
}
