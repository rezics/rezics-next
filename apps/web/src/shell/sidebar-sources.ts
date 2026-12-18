import { pickZoneName } from '@rezics/composition';
import type { KernelClient } from '@rezics/client';
import { formatMyRealmsCurrent } from '../community/my-realms-current/native';
import { realmHomePath } from '../community/realm-destination';
import { homeFeedDestination, homeFeedTitle } from '../features/pages/home-feed-destination';
import { readHomeFeedPage } from '../features/pages/home-feed-read';
import type { ShellCommunity } from './community-navigation';

/** Each optional section gets one current owner window. Membership and ownership are separate from Following. */
export async function readSidebarSource(
  client: KernelClient,
  source: 'joined' | 'owned' | 'updates',
  authorization: string,
  locale: string,
  signal: AbortSignal,
): Promise<ShellCommunity[]> {
  const options = { headers: { authorization }, fetch: { signal, cache: 'no-store', redirect: 'manual' } } as const;
  if (source === 'owned') {
    const result = await client.zones.get({ ...options, query: { limit: '12', deleted: 'false' } });
    if (!result.data) throw new Error('Zone list unavailable');
    return result.data.zones.flatMap((zone) => {
      const title = pickZoneName(zone, locale).text;
      return title ? [{ kind: 'owned' as const, id: zone.id, title, path: `/my/zones/${zone.id}/edit` as const }] : [];
    });
  }
  if (source === 'joined') {
    const result = await client.me.realms.get({ ...options, query: {} });
    if (!result.data) throw new Error('Membership list unavailable');
    return formatMyRealmsCurrent(result.data)
      .realms.filter((row) => row.current.actions.enter.state === 'available')
      .map((row) => ({
        kind: 'joined',
        id: row.realmId,
        title: row.name,
        path: realmHomePath(row.realmId),
      }));
  }
  const result = await readHomeFeedPage(client, { stream: 'following' }, authorization, signal);
  if (result.state !== 'ready' || result.page.sources.following !== 'ready')
    throw new Error('Following feed unavailable');
  const rows = new Map<string, ShellCommunity>();
  for (const item of result.page.feedItems) {
    if (item.source !== 'following') continue;
    const href = homeFeedDestination(item, locale);
    if (!href?.startsWith(`/${locale}/`)) continue;
    const path = href.slice(locale.length + 1) as `/${string}`;
    if (!rows.has(path)) rows.set(path, { kind: 'updates', id: path, path, title: homeFeedTitle(item, locale) });
  }
  return [...rows.values()];
}
