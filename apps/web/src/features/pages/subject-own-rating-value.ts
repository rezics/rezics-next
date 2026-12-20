import type { VoteRead } from '@rezics/client';

/** Decode the native vote and its visibility together; absence is transported as 404, never nullable units. */
export function decodeOwnRatingValue(value: unknown): Pick<VoteRead, 'units' | 'audience' | 'revision'> | null {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('audience' in value) ||
    (value.audience !== 'private' && value.audience !== 'public') ||
    !('revision' in value) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    !('units' in value) ||
    typeof value.units !== 'number' ||
    !Number.isSafeInteger(value.units)
  )
    return null;
  return { units: value.units, audience: value.audience, revision: value.revision };
}
