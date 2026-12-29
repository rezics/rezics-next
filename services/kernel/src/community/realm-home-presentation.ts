import type { Pool } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import type { CommunityPresentation, CommunityPresentationSchema } from '../content/community-presentation.ts';
import { readCommunityPresentations } from './domain-ports.ts';
import type { ReadContext } from '../content/reads.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';

/** The native reader owns both Realm rounds and all optional source checks.
 * A home consumes that protocol once, without a second presentation authority.
 */
export async function readRealmHomePresentation(
  deps: Readonly<{ pool: Pool; access: Access; clock: () => Date; deadlineNow: () => number }>,
  realmId: string,
  context: ReadContext,
  options?: { includeJoin: boolean },
): Promise<CommunityPresentation | null> {
  if (routeOf(realmId) === null) return null;
  try {
    return (await readCommunityPresentations(deps, [realmId], context, options)).get(realmId) ?? null;
  } catch (error) {
    if (error instanceof ProblemError) {
      if (error.code === 'not_found') return null;
      throw error;
    }
    const reason = classifyUnavailability(error);
    throw new ProblemError(
      reason === 'deadline'
        ? 'deadline_exceeded'
        : reason === 'contention'
          ? 'transaction_retry_exhausted'
          : reason === 'overloaded'
            ? 'overloaded'
            : reason === 'moved' || reason === 'fenced'
              ? 'partition_unavailable'
              : 'dependency_unavailable',
    );
  }
}

/** Materialize readonly derivative collections for the HTTP schema's JSON DTO. */
export function communityPresentationResponse(
  value: CommunityPresentation,
): import('typebox').Static<ReturnType<typeof CommunityPresentationSchema>> {
  const imageResponse = (image: CommunityPresentation['avatar' | 'banner']) =>
    image.state === 'available'
      ? {
          state: image.state,
          value: { ...image.value, variants: image.value.variants.map((variant) => ({ ...variant })) },
        }
      : image;
  return { ...value, avatar: imageResponse(value.avatar), banner: imageResponse(value.banner) };
}
