import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { readerSessionSource } from '../reader/lifetime';

/** A change of account, even away and back, retires the mounted private read and all of its continuations. */
export function useZoneReaderCurrent(read: unknown) {
  const reader = read && typeof read === 'object' && 'reader' in read ? read.reader : undefined;
  const client = useContext(QueryClientContext);
  const source = readerSessionSource(reader ? client : undefined);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const held = useRef({ read, source, revision });
  if (held.current.read !== read) held.current = { read, source, revision };
  return (
    reader === undefined ||
    (typeof reader === 'string' &&
      held.current.source === source &&
      held.current.revision === revision &&
      source.read()?.subject === reader)
  );
}

/** Clear the old document and its portals before a persisted departure, even if a fresh read stalls. */
export function useZoneWithdrawal(read: object | undefined) {
  const [withdrawn, setWithdrawn] = useState(false);
  useLayoutEffect(() => {
    setWithdrawn(false);
    if (!read) return;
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
