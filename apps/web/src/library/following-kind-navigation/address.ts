import type { FollowListKind } from '../follow-transport';

export const followingKinds = [
  'all',
  'zone',
  'realm',
  'page',
  'actor',
  'organization',
  'subject',
  'collection',
  'realm_category',
] as const satisfies readonly ('all' | FollowListKind)[];

export type FollowingKind = (typeof followingKinds)[number];
export function followingKind(value: unknown): FollowingKind | null {
  if (value === undefined) return 'all';
  return followingKinds.find((kind) => kind === value) ?? null;
}

/** Commerce owns the native population selector and kind-bound cursors. */
export const followingKindProducer = 'native' as const;
