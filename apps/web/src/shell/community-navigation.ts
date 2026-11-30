import type { KernelClient } from '@rezics/client';
import { followListQuery, getFollowList, type FollowEdge } from '../library/follow-transport';

type NativeDestination = Extract<NonNullable<FollowEdge['destination']>, { kind: 'space' | 'realm' | 'zone' }>;
type ShellFollowType = 'space' | 'zone';
export type ShellCommunity = {
  id: string;
  kind: NativeDestination['kind'];
  title: string;
  titleLanguage?: string;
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
    !destination ||
    (destination.kind !== 'space' && destination.kind !== 'realm' && destination.kind !== 'zone') ||
    follow.targetType !== (destination.kind === 'zone' ? 'zone' : 'space')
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

function shellDestinationPath(destination: NativeDestination): `/${string}` {
  switch (destination.kind) {
    case 'space':
      return `/spaces/${encodeURIComponent(destination.address)}`;
    case 'realm':
      return `/realms/${encodeURIComponent(destination.realmId)}`;
    case 'zone':
      return `/zones/${encodeURIComponent(destination.zoneId)}`;
  }
}

/** Each destination family gets its own bounded first page. */
export async function loadShellCommunities(
  client: KernelClient,
  authorization: string,
): Promise<Omit<ShellCommunities, 'subject' | 'locale'>> {
  const types = ['space', 'zone'] as const;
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
