import { useEffect, useState } from 'react';

type Area = 'clips' | 'sets' | 'selections' | 'conversations';

// One channel per document. The writer already owns its result. Other Connect
// windows need only the store name, never a clip, query or private annotation.
let channel: BroadcastChannel | undefined;
function changes() {
  if (typeof document === 'undefined') return;
  try {
    return (channel ??= new BroadcastChannel('rezics-connect-device'));
  } catch {
    // Storage can still be available when cross-window messaging is disabled.
    return;
  }
}

export function deviceChanged(area: Area) {
  try {
    changes()?.postMessage(area);
  } catch {
    // The transaction has committed. A failed notification cannot undo it.
    channel = undefined;
  }
}

export function useDeviceVersion(area: Area, observe?: (update: () => void) => () => void) {
  const [version, advance] = useState(0);
  useEffect(() => {
    const source = observe ? undefined : changes();
    let pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function resume() {
      if (pending && !document.hidden && !timer) {
        timer = setTimeout(() => {
          timer = undefined;
          if (document.hidden) return;
          pending = false;
          advance((value) => value + 1);
        }, 40);
      }
    }
    function changed() {
      pending = true;
      resume();
    }
    function receive({ data }: MessageEvent) {
      if (data === area) changed();
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) changed();
    }
    const unsubscribe = observe?.(changed);
    source?.addEventListener('message', receive);
    document.addEventListener('visibilitychange', changed);
    if (!source) window.addEventListener('focus', changed);
    window.addEventListener('pageshow', restored);
    return () => {
      unsubscribe?.();
      clearTimeout(timer);
      source?.removeEventListener('message', receive);
      document.removeEventListener('visibilitychange', changed);
      if (!source) window.removeEventListener('focus', changed);
      window.removeEventListener('pageshow', restored);
    };
  }, [area, observe]);
  return version;
}
