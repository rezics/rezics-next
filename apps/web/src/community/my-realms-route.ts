import type { QueryClient } from '@tanstack/react-query';
import { getLocale } from '../paraglide/runtime.js';
import { captureMyRealmsCaller } from './my-realms-lifetime';
import { myRealmsQuery } from './realm-membership-queries';

export { useMyRealmsInventoryVisit } from './my-realms-lifetime';

export async function loadMyRealmsVisit(client: QueryClient, cursor: string | undefined, signal: AbortSignal) {
  const caller = await captureMyRealmsCaller(client, {
    cursor,
    locale: getLocale(),
    credentialMode: 'session',
  });
  const stopOnAbort = () => caller.retire();
  signal.addEventListener('abort', stopOnAbort, { once: true });
  try {
    signal.throwIfAborted();
    const page = await client.fetchQuery(myRealmsQuery(cursor, caller));
    signal.throwIfAborted();
    return { page, visit: caller.acceptLoaderResult(page) };
  } catch (error) {
    caller.retire();
    throw error;
  } finally {
    signal.removeEventListener('abort', stopOnAbort);
  }
}
