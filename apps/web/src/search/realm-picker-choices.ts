import type { HomeRealmRequest } from '../features/pages/realm-lookup';
import { getLocale } from '../paraglide/runtime.js';
import { publicRealmDestinations } from '../community/realm-discovery/source';

/** Keep the anonymous directory order and continuation, without projecting full discovery cards. */
export async function readPublicRealmChoices(cursor: string | undefined, signal: AbortSignal) {
  signal.throwIfAborted();
  const data = cursor ? { cursor } : {};
  const { readRealmDiscovery } = await import('./realm-discovery-loader');
  signal.throwIfAborted();
  const result = await readRealmDiscovery({ data: { ...data, locale: getLocale(), sort: 'all' }, signal });
  signal.throwIfAborted();
  if (result.kind !== 'ready') throw new Error('Realm directory unavailable');
  return {
    realms: publicRealmDestinations(result.realms).map(({ realmId, name, address }) => ({
      realmId,
      title: name,
      address,
    })),
    next: result.next,
  };
}

/** A resolved address or ID names a choice only. Membership remains a separate read. */
export async function findRealmChoice(viewer: string | null, query: HomeRealmRequest, signal: AbortSignal) {
  signal.throwIfAborted();
  const { readHomeRealmChoice } = await import('../features/pages/home-queries');
  signal.throwIfAborted();
  const result = await readHomeRealmChoice({
    data: { ...query, locale: getLocale(), ...(viewer === null ? {} : { viewer }) },
    signal,
  });
  signal.throwIfAborted();
  if (result.status !== 'ready') return null;
  const { realmId, title, address } = result.realm;
  return { realmId, title, address };
}
