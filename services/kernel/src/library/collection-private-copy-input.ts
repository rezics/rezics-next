import type { CollectionTarget, ResourceSummary, PresentedReadingDestination } from '@rezics/operations/resource';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';

export const COLLECTION_COPY_LIMIT = 10;

export type CollectionCopySelection = Readonly<{
  sourceRevision: number;
  memberIds: readonly string[];
}>;

export type CollectionPrivateCopy = CollectionCopySelection &
  Readonly<{
    sourceCollectionId: string;
    previewSha256: string;
    notes?: readonly { memberId: string; note: string }[];
  }>;

export type CollectionCopyPreview = Readonly<{
  source: { id: string; revision: number; title: string };
  noteDigests: string[];
  members: {
    id: string;
    target: CollectionTarget;
    subjectId: string | null;
    resource?: ResourceSummary | null;
    destination?: PresentedReadingDestination;
  }[];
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

export function parseCollectionPrivateCopy(
  input: CollectionPrivateCopy,
  readNote: (value: unknown) => string,
): CollectionPrivateCopy {
  if (
    typeof input.sourceCollectionId !== 'string' ||
    routeOf(input.sourceCollectionId) === null ||
    typeof input.previewSha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(input.previewSha256)
  )
    throw new ProblemError('invalid_request');
  const selection = parseCollectionCopySelection(input);
  const notes = new Map<string, string>();
  if (input.notes !== undefined) {
    if (!Array.isArray(input.notes) || !input.notes.length || input.notes.length > selection.memberIds.length)
      throw new ProblemError('invalid_request');
    for (const entry of input.notes) {
      const id = typeof entry?.memberId === 'string' ? entry.memberId.toLowerCase() : null;
      if (!id || !selection.memberIds.includes(id) || notes.has(id)) throw new ProblemError('invalid_request');
      notes.set(id, readNote(entry.note));
    }
  }
  return {
    ...selection,
    ...(notes.size ? { notes: Array.from(notes, ([memberId, note]) => ({ memberId, note })) } : {}),
    sourceCollectionId: input.sourceCollectionId.toLowerCase(),
    previewSha256: input.previewSha256,
  };
}
