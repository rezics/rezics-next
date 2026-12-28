import { derivedId, routeOf } from '../route/route.ts';

export type DynamicBuiltinCollectionKey =
  | Readonly<{ kind: 'everything' }>
  | Readonly<{ kind: 'liked' }>
  | Readonly<{ kind: 'state'; profileId: string; stateSetId: string; stateId: string }>;

export type BuiltinCollectionKey = DynamicBuiltinCollectionKey | Readonly<{ kind: 'favorites' }>;

function assertMetadataId(value: unknown): asserts value is string {
  // Require the absolute end of input, including rejecting a trailing newline.
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_.-]{0,63}(?![\s\S])/.test(value))
    throw new RangeError('Builtin state metadata IDs must be 1 to 64 lowercase ASCII identifier characters');
}

export function builtinCollectionId(ownerAccountId: string, key: BuiltinCollectionKey): string {
  const route = routeOf(ownerAccountId);
  if (route === null || ownerAccountId.length !== 36)
    throw new RangeError('Builtin owner must be a lowercase routable UUID');

  switch (key.kind) {
    case 'everything':
    case 'liked':
    case 'favorites':
      return derivedId(ownerAccountId, JSON.stringify(['library.collection.builtin', 1, key.kind]), route);
    case 'state': {
      const { profileId, stateSetId, stateId } = key;
      assertMetadataId(profileId);
      assertMetadataId(stateSetId);
      assertMetadataId(stateId);
      return derivedId(
        ownerAccountId,
        JSON.stringify(['library.collection.builtin', 1, 'state', profileId, stateSetId, stateId]),
        route,
      );
    }
    default:
      throw new RangeError('Invalid builtin collection kind');
  }
}

/** Everything and Liked are always addressable before the profile-dependent state ID range. */
export async function discoverBuiltinKeys(
  owner: string,
  after: string | null,
  limit: number,
  states: (
    after: string | null,
    limit: number,
  ) => Promise<readonly Extract<DynamicBuiltinCollectionKey, { kind: 'state' }>[]>,
): Promise<DynamicBuiltinCollectionKey[]> {
  const everything = builtinCollectionId(owner, { kind: 'everything' });
  const liked = builtinCollectionId(owner, { kind: 'liked' });
  const keys: DynamicBuiltinCollectionKey[] = [];
  if (after === null) keys.push({ kind: 'everything' });
  if (keys.length < limit && (after === null || after === everything)) keys.push({ kind: 'liked' });
  if (keys.length < limit) {
    // Neither fixed identity has consumed any of the range ordered by state Collection ID.
    const stateAfter = after === everything || after === liked ? null : after;
    keys.push(...(await states(stateAfter, limit - keys.length)));
  }
  return keys;
}
