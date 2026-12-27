import type { QueryClient } from '@tanstack/react-query';
import { browserObservation } from '../session';

/** One invitation per tab and reader. The destination still owns admission and explicit insertion. */
export function postTransfer<T>() {
  const pending = new WeakMap<QueryClient, { value: T; retire: () => void }>();
  function offer(client: QueryClient, value: T) {
    pending.get(client)?.retire();
    const owner = browserObservation(client);
    if (owner.getSnapshot().state !== 'signed-in') return;
    const retire = () => {
      if (pending.get(client)?.retire !== retire) return;
      pending.delete(client);
      clearTimeout(expiry);
      release();
    };
    const release = owner.subscribeRetirement(retire);
    const expiry = setTimeout(retire, 45_000);
    pending.set(client, { value, retire });
    return retire;
  }
  return { offer, get: (client: QueryClient) => pending.get(client) };
}
