import type { CollectionTarget, ResourceSummary } from '@rezics/operations/resource';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';

export const COLLECTION_COPY_LIMIT = 10;

export type CollectionCopySelection = Readonly<{
  sourceRevision: number;
  memberIds: readonly string[];
}>;

export type CollectionPrivateCopy = CollectionCopySelection &
  Readonly<{ sourceCollectionId: string; previewSha256: string }>;

export type CollectionCopyPreview = Readonly<{
  source: { id: string; revision: number; title: string };
  members: { id: string; target: CollectionTarget; subjectId: string | null; resource?: ResourceSummary | null }[];
  previewSha256: string;
}>;

export function parseCollectionCopySelection(input: CollectionCopySelection): CollectionCopySelection {
  if (
    !Number.isInteger(input.sourceRevision) ||
    input.sourceRevision < 1 ||
    input.sourceRevision > 2_147_483_647 ||
    !Array.isArray(input.memberIds) ||
    input.memberIds.length < 1 ||
    input.memberIds.length > COLLECTION_COPY_LIMIT ||
    input.memberIds.some((id) => typeof id !== 'string' || routeOf(id) === null)
  )
    throw new ProblemError('invalid_request');
  const memberIds = input.memberIds.map((id) => id.toLowerCase());
  if (new Set(memberIds).size !== memberIds.length) throw new ProblemError('invalid_request');
  return { sourceRevision: input.sourceRevision, memberIds };
}

export function parseCollectionPrivateCopy(input: CollectionPrivateCopy): CollectionPrivateCopy {
  if (
    typeof input.sourceCollectionId !== 'string' ||
    routeOf(input.sourceCollectionId) === null ||
    typeof input.previewSha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(input.previewSha256)
  )
    throw new ProblemError('invalid_request');
  return {
    ...parseCollectionCopySelection(input),
    sourceCollectionId: input.sourceCollectionId.toLowerCase(),
    previewSha256: input.previewSha256,
  };
}
