import type { DirectoryApp } from '@rezics/auth-contract';
import { createContext } from 'react';
import type { Client, developerRequest } from '../../../developer-apps';

export const Listings = createContext<DirectoryApp[]>([]);
export const DeveloperSource = createContext<typeof developerRequest | null>(null);

// Match the service's one public entry per app, ordered by client ID.
// Never pass the private registration through to directory consumers.
export function publicEntries(clients: Client[], organization: DirectoryApp['organization']) {
  const entries = new Map<string, DirectoryApp>();
  for (const { app_id, name, platform, status, publication } of clients.toSorted((a, b) =>
    a.client_id.localeCompare(b.client_id),
  )) {
    if (status !== 'published' || !publication?.listed || entries.has(app_id)) continue;
    const { homepage, privacy, support } = publication;
    entries.set(app_id, { app_id, name, platform, organization, homepage, privacy, support });
  }
  return [...entries.values()];
}
