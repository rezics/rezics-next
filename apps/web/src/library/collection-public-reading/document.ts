import { useLayoutEffect, type RefObject } from 'react';

/** A persisted document bypasses the route loader. Keep its old notes hidden until a fresh read. */
export function usePublicCollectionRestore(surface: RefObject<HTMLElement | null>, enabled = true) {
  useLayoutEffect(() => {
    if (!enabled) return;
    const hide = (event: PageTransitionEvent) => {
      if (event.persisted && surface.current) surface.current.hidden = true;
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [surface, enabled]);
}
