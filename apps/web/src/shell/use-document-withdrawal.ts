import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

const reloading = new WeakSet<PageTransitionEvent>();

/** A frozen Work or Zone can restore several readers. Retire the old observation
 * before freeze. A newly admitted read can mount its own rows. */
export function useDocumentWithdrawal(read: object | undefined) {
  const [withdrawn, setWithdrawn] = useState<WeakSet<object>>();
  useLayoutEffect(() => {
    if (!read) return;
    const transition = (event: PageTransitionEvent) => {
      if (!event.isTrusted || !event.persisted) return;
      flushSync(() => setWithdrawn(new WeakSet([read])));
      if (event.type !== 'pageshow' || reloading.has(event)) return;
      reloading.add(event);
      window.location.reload();
    };
    window.addEventListener('pagehide', transition);
    window.addEventListener('pageshow', transition);
    return () => {
      window.removeEventListener('pagehide', transition);
      window.removeEventListener('pageshow', transition);
    };
  }, [read]);
  return !!read && withdrawn?.has(read) === true;
}
