import { realmHomePath } from '../community/realm-destination';
import type { KernelClient } from '@rezics/client';
import { followListQuery, getFollowList, type FollowEdge } from '../library/follow-transport';

type NativeDestination = Extract<NonNullable<FollowEdge['destination']>, { kind: 'realm' | 'zone' }>;
type ShellFollowType = 'realm' | 'zone';
export type ShellCommunity = {
  id: string;
  kind: NativeDestination['kind'];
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

/** Remember the current destinations supplied by the native FULL projection. */
export function shellFollowDestination(follow: FollowEdge): ShellCommunity | null {
  const { target, destination } = follow;
  if (
    follow.state !== 'following' ||
    !target ||
    !('label' in target) ||
    !target.label ||
    target.id !== follow.targetId ||
    !destination ||
    (destination.kind !== 'realm' && destination.kind !== 'zone') ||
    (destination.kind === 'zone' ? destination.zoneId : destination.realmId) !== follow.targetId ||
    follow.targetType !== destination.kind
  )
    return null;
  const title = typeof target.label === 'string' ? target.label : target.label.value;
  const titleLanguage = typeof target.label === 'string' ? undefined : target.label.language;
  const path = shellDestinationPath(destination);
  return {
    id: follow.targetId,
    kind: destination.kind,
    title,
    ...(titleLanguage === undefined ? {} : { titleLanguage }),
    path,
  };
}

export function shellZonePath(id: string): `/zones/${string}` {
  return `/zones/${encodeURIComponent(id)}`;
}

function shellDestinationPath(destination: NativeDestination): `/${string}` {
  return destination.kind === 'zone'
    ? shellZonePath(destination.zoneId)
    : realmHomePath(destination.realmId, destination.address);
}

/** Each destination family gets its own bounded first page. */
export async function loadShellCommunities(
  client: KernelClient,
  authorization: string,
): Promise<Omit<ShellCommunities, 'subject' | 'locale'>> {
  const types = ['realm', 'zone'] as const;
  const pages = await Promise.allSettled(
    types.map(async (targetType) => {
      const result = await getFollowList(
        client,
        authorization,
        followListQuery(undefined, SHELL_COMMUNITY_LIMIT, targetType),
      );
      if (result.error || !result.data) throw new Error('Community navigation unavailable');
      return {
        items: result.data.follows.flatMap((follow) => {
          const item = follow.targetType === targetType ? shellFollowDestination(follow) : null;
          return item ? [item] : [];
        }),
        more: !!result.data.next,
      };
    }),
  );
  const unavailable = types.filter((_, index) => pages[index]?.status === 'rejected');
  if (unavailable.length === types.length) throw new Error('Community navigation unavailable');
  return {
    items: pages.flatMap((page) => (page.status === 'fulfilled' ? page.value.items : [])),
    more: pages.some((page) => page.status === 'fulfilled' && page.value.more),
    ...(unavailable.length ? { unavailable } : {}),
  };
}
