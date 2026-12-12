import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/** Clear the old document and its portals before a persisted departure, even if a fresh read stalls. */
export function useZoneWithdrawal(read: object) {
  const [withdrawn, setWithdrawn] = useState(false);
  useLayoutEffect(() => {
    setWithdrawn(false);
    const transition = (event: PageTransitionEvent) => {
      if (!event.isTrusted || !event.persisted) return;
      flushSync(() => setWithdrawn(true));
      if (event.type === 'pageshow') window.location.reload();
    };
    window.addEventListener('pagehide', transition);
    window.addEventListener('pageshow', transition);
    return () => {
      window.removeEventListener('pagehide', transition);
      window.removeEventListener('pageshow', transition);
    };
  }, [read]);
  return withdrawn;
}
