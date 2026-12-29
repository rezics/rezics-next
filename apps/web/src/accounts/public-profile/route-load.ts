import type { QueryClient } from '@tanstack/react-query';
import { readAgentPage } from '../../features/pages/agent-actions';
import { profileQuery, type ProfileSelection } from '../../features/pages/agent-queries';

/** Realms replaces its native loader page. Other visits must refresh the exact entry that will hydrate. */
export function loadPublicProfile(client: QueryClient, selection: ProfileSelection) {
  if (selection.view === 'realms') {
    const { handle, locale, view, cursor, search } = selection;
    return readAgentPage({ data: { handle, locale, view, cursor, search } });
  }
  const query = profileQuery(selection);
  return client.fetchQuery({ ...query, staleTime: 0 }).catch((error: unknown) => {
    client.removeQueries({ queryKey: query.queryKey });
    throw error;
  });
}
