import type { QueryClient } from '@tanstack/react-query';
import { retireMyRealmsNavigation } from './my-realms-navigation';

// Search and synchronous departure run even when the inventory loader and view have never loaded.
export function myRealmsSearch(search: Record<string, unknown>) {
  return typeof search.cursor === 'string' && search.cursor ? { cursor: search.cursor } : {};
}

export function leaveMyRealms({ context }: { context: { queryClient: QueryClient } }) {
  retireMyRealmsNavigation(context.queryClient);
}
