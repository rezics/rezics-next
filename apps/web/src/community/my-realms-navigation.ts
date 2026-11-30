import type { QueryClient } from '@tanstack/react-query';
import type { MyRealmsSessionSource } from './my-realms-lifetime';

export const myRealmsSources = new WeakMap<QueryClient, MyRealmsSessionSource>();

/** Leaving the route synchronously clears any existing continuation and focus owner. */
export function retireMyRealmsNavigation(client: QueryClient) {
  myRealmsSources.get(client)?.clearNavigation();
}
