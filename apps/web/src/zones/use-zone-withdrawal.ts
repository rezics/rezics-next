import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useRef, useSyncExternalStore } from 'react';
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
