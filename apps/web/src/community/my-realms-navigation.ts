import type { QueryClient } from '@tanstack/react-query';
import type { MyRealmsSessionSource } from './my-realms-lifetime';

const sessions = new WeakMap<QueryClient, MyRealmsSessionSource>();

/** Only an inventory reader supplies the constructor that subscribes to the session cache. */
export function myRealmsSourceFor(client: QueryClient, Source: typeof MyRealmsSessionSource) {
  let source = sessions.get(client);
  if (!source) {
    source = new Source(client);
    sessions.set(client, source);
  }
  return source;
}

/** Route leave is synchronous even when the inventory loader has never run. */
export function retireMyRealmsNavigation(client: QueryClient) {
  sessions.get(client)?.clearNavigation();
}
