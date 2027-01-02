import { useEffectEvent, useLayoutEffect } from 'react';

/**
 * Schedule one read per stable receipt and delay. Pass null to stop. The owner
 * decides whether the next receipt still authorizes a read and bounds the series.
 */
export function useVisibleRead(identity: unknown, delayMs: number | null, read: () => void) {
  const run = useEffectEvent(read);
  useLayoutEffect(() => {
    if (delayMs === null || !Number.isFinite(delayMs) || typeof window === 'undefined') return;
    return scheduleVisibleRead(delayMs, () => run());
  }, [identity, delayMs]);
}

/** Yield between serial reads. The caller owns the limit and rechecks the target on return. */
export function nextVisibleRead(signal: AbortSignal, delayMs = 0) {
  signal.throwIfAborted();
  if (typeof window === 'undefined') return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const stop = scheduleVisibleRead(delayMs, () => {
      signal.removeEventListener('abort', abort);
      resolve();
    });
    const abort = () => {
      stop();
      reject(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
  });
}

function scheduleVisibleRead(delayMs: number, run: () => void) {
  let remaining = Math.max(0, delayMs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let started = 0;
  let away = false;
  let done = false;
  const paused = () => away || document.visibilityState === 'hidden' || navigator.onLine === false;
  const pause = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining = Math.max(0, remaining - Math.max(0, Date.now() - started));
  };
  const update = () => {
    if (done) return;
    if (paused()) {
      pause();
      return;
    }
    if (timer !== undefined) return;
    started = Date.now();
    const interval = Math.min(Math.ceil(remaining), 2_147_483_647);
    const scheduled = setTimeout(() => {
      if (timer !== scheduled || done) return;
      timer = undefined;
      remaining -= interval;
      if (remaining > 0 || paused()) {
        update();
        return;
      }
      stop();
      run();
    }, interval);
    timer = scheduled;
  };
  const hide = () => {
    away = true;
    pause();
  };
  const show = () => {
    away = false;
    update();
  };
  const stop = () => {
    done = true;
    pause();
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('offline', update);
    window.removeEventListener('online', update);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
  };
  document.addEventListener('visibilitychange', update);
  window.addEventListener('offline', update);
  window.addEventListener('online', update);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  update();
  return stop;
}
