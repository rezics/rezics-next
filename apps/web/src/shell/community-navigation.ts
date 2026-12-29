import { sidebarPinLimit } from '@rezics/client';
import { realmHomePath } from '../community/realm-destination';
import type { KernelClient } from '@rezics/client';
import {
  followListQuery,
  getFollowList,
  followsPoint,
  type FollowEdge,
  type FollowPointPage,
} from '../library/follow-transport';
import { subjectHref } from '../subject/subject-href';

export const shellFollowTypes = ['realm', 'zone', 'actor', 'organization', 'collection', 'subject'] as const;
export type ShellFollowType = (typeof shellFollowTypes)[number];
export type ShellCommunity = {
  id: string;
  kind: ShellFollowType | 'link' | 'owned' | 'joined' | 'updates';
  title: string;
  titleLanguage?: string;
  avatar?: string;
  path: `/${string}`;
};
export type ShellCommunities = {
  subject: string;
  locale: string;
  items: ShellCommunity[];
  more: boolean;
  unavailable?: readonly ShellFollowType[];
};
export const SHELL_COMMUNITY_LIMIT = 12;
export const SHELL_PIN_LIMIT = sidebarPinLimit;

/** An account attribution names the agent. Only the followed Subject id can open its page. */
export function shellFollowDestination(
  follow: FollowEdge | NonNullable<FollowPointPage['follow']>,
  locale = 'en',
): ShellCommunity | null {
  const { target, destination, targetType, targetId: id } = follow;
  if (follow.state !== 'following' || !target || !('id' in target)) return null;
  if (
    'displayName' in target &&
    targetType === 'subject' &&
    (target.kind === 'actor' || target.kind === 'organization')
  ) {
    if (!target.displayName) return null;
    return { id, kind: target.kind, title: target.displayName, path: subjectPath(id, '', locale) };
  }
  if (!('label' in target) || !target.label || target.id !== id) return null;
  const title = typeof target.label === 'string' ? target.label : target.label.value;
  const language = typeof target.label === 'string' ? undefined : target.label.language;
  const identity = { id, title, ...(language ? { titleLanguage: language } : {}) };
  if (!title) return null;
  if (targetType === 'subject') return { ...identity, kind: targetType, path: subjectPath(id, title, locale) };
  if (targetType === 'collection')
    return { ...identity, kind: targetType, path: `/collections/${encodeURIComponent(id)}` };
  if (targetType === 'zone' && destination?.kind === 'zone' && destination.zoneId === id)
    return { ...identity, kind: targetType, path: shellZonePath(id) };
  if (targetType === 'realm' && destination?.kind === 'realm' && destination.realmId === id)
    return { ...identity, kind: targetType, path: realmHomePath(id, destination.address) };
  return null;
}

function subjectPath(id: string, label: string, locale: string): `/${string}` {
  const { params } = subjectHref({ id, label }, locale);
  return `/subjects/${encodeURIComponent(id)}/${params.slug}`;
}

export function shellZonePath(id: string): `/zones/${string}` {
  return `/zones/${encodeURIComponent(id)}`;
}

/** Each enabled destination family gets its own bounded first page. */
export async function loadShellCommunities(
  client: KernelClient,
  authorization: string,
  types: readonly ShellFollowType[] = ['realm', 'zone'],
  locale = 'en',
  signal?: AbortSignal,
): Promise<Omit<ShellCommunities, 'subject' | 'locale'>> {
  const pages = await Promise.allSettled(
    types.map(async (kind) => {
      const result = await getFollowList(
        client,
        authorization,
        followListQuery(undefined, SHELL_COMMUNITY_LIMIT, kind),
        signal,
      );
      if (result.error || !result.data) throw new Error('Community navigation unavailable');
      return {
        items: result.data.follows.flatMap((follow) => {
          const item = shellFollowDestination(follow, locale);
          return item?.kind === kind ? [item] : [];
        }),
        more: !!result.data.next,
      };
    }),
  );
  const unavailable = types.filter((_, index) => pages[index]?.status === 'rejected');
  if (types.length && unavailable.length === types.length) throw new Error('Community navigation unavailable');
  return {
    items: pages.flatMap((page) => (page.status === 'fulfilled' ? page.value.items : [])),
    more: pages.some((page) => page.status === 'fulfilled' && page.value.more),
    ...(unavailable.length ? { unavailable } : {}),
  };
}

/** Resolve only explicitly selected follows outside the first pages, never walk continuation cursors. */
export async function loadSelectedFollows(
  client: KernelClient,
  subject: string,
  locale: string,
  ids: string[],
  signal: AbortSignal,
) {
  const items: ShellCommunity[] = [];
  for (let offset = 0; offset < ids.length; offset += 4) {
    const page = await Promise.all(
      ids.slice(offset, offset + 4).map(async (targetId) => {
        const result = await followsPoint(client, targetId).get({
          query: { view: 'FULL' },
          fetch: { cache: 'no-store', redirect: 'manual', signal },
        });
        if (result.status >= 500) throw new Error('Follow unavailable');
        const follow = result.data?.follow;
        if (!follow || follow.ownerId !== subject || follow.targetId !== targetId) return null;
        return shellFollowDestination(follow, locale);
      }),
    );
    for (const item of page) if (item) items.push(item);
  }
  return items;
}
