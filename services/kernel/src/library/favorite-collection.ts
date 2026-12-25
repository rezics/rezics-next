import type { CollectionMembership } from '@rezics/operations/resource';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { builtinCollectionId } from './builtin-identity.ts';

/** Personal membership is resolved by its owner, including the account fence and current source checks. */
export type FavoriteCollectionReader = (
  actor: Actor,
  options: { limit?: number; cursor?: string },
  deadline: number,
) => Promise<{ collectionId: string; entries: readonly CollectionMembership[]; nextCursor: string | null }>;

export function isFavoriteCollection(actor: Actor, id: string) {
  return (
    actor.kind === 'account' &&
    (actor.requestedBy === null || actor.requestedBy === actor.accountId) &&
    id === builtinCollectionId(actor.accountId, { kind: 'favorites' })
  );
}

export async function readFavoriteCollection(
  read: FavoriteCollectionReader | undefined,
  actor: Actor,
  id: string,
  options: { limit?: number; cursor?: string; sort?: unknown; filter?: unknown },
  deadline: number,
) {
  if (actor.kind !== 'account' || !isFavoriteCollection(actor, id) || !actor.scopes.includes('collection:read'))
    throw new ProblemError('not_found');
  if (!read) throw new ProblemError('dependency_unavailable');
  if (options.sort !== undefined || options.filter !== undefined) throw new ProblemError('unsupported_query');
  const page = await read(
    actor,
    {
      limit: Math.min(options.limit ?? 20, 20),
      ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
    },
    deadline,
  );
  if (page.collectionId !== id) throw new ProblemError('dependency_unavailable');
  return {
    collection: {
      id,
      curatorAccountId: actor.accountId,
      membershipKind: 'curated' as const,
      builtinKind: 'favorites' as const,
      builtin: { kind: 'favorites' as const },
      title: null,
      description: null,
      visibility: 'private' as const,
      revision: 0 as const,
      presentationKind: null,
      presentationKindSource: 'mixed' as const,
      cover: null,
      coverSource: 'none' as const,
      memberCount: null,
      orderEpoch: 0 as const,
    },
    members: page.entries.map(({ id, target, resource, subjectId, note, addedAt }) => ({
      id,
      target,
      subjectId,
      note,
      addedAt,
      ...(resource === undefined ? {} : { resource }),
    })),
    next: page.nextCursor,
  };
}
