import type { KernelClient } from '@rezics/client';
import { isPopulationAddress } from './rating-population-value';

export const POPULATION_LIMIT = 20;
export const REALM_TITLE_LIMIT = 1024;
export type RealmLabel = { id: string; name: string; address?: string };

function realmLabel(id: string, value: unknown): RealmLabel | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const realm = value as Record<string, unknown>;
  if (realm.realmId !== id || typeof realm.title !== 'string') return null;
  const titleLength = [...realm.title].length;
  if (titleLength < 1 || titleLength > REALM_TITLE_LIMIT) return null;
  const label = { id, name: realm.title };
  return isPopulationAddress(realm.address) ? { ...label, address: realm.address } : label;
}

/** Resolve only the current directory window. A population by itself confers no permission to see a name. */
export async function readRatingRealmLabels(
  client: KernelClient,
  ids: readonly string[],
  authorization: string | null,
  signal: AbortSignal,
) {
  if (ids.length > POPULATION_LIMIT) throw new Error('Too many rating sources');
  const headers: Record<string, string> = authorization ? { authorization } : {};
  const fetch = { signal };
  signal.throwIfAborted();
  return Promise.all(
    ids.map(async (id) => {
      try {
        // Use the installed generated Realm route; a population's presence/count grants no Realm read.
        const result = await client.realms({ realmId: id }).get({ headers, fetch });
        signal.throwIfAborted();
        return result.status === 200 ? realmLabel(id, result.data?.realm) : null;
      } catch {
        signal.throwIfAborted();
        return null;
      }
    }),
  );
}
