import type { PageAuthor } from '../identity/read';
import type { LibrarySubject } from '../library/subject-summary';
import type { FavoriteSort, FavoriteEntry as NativeEntry, FavoritePage as NativePage } from '@rezics/client';

import {
  collectionTargetIdentity,
  isCollectionTarget,
  type CollectionTarget,
  type ResourceSummary,
} from '@rezics/operations/resource';
export type { FavoriteSort, FavoriteStates } from '@rezics/client';
export type FavoriteTarget = ResourceSummary & {
  subject?: LibrarySubject | undefined;
  author?: PageAuthor;
};
export type FavoriteEntry = Omit<NativeEntry, 'target' | 'resource' | 'subjectId'> & { target: FavoriteTarget | null };
export type FavoritePage = Omit<NativePage, 'entries'> & { entries: FavoriteEntry[] };

export const favoriteBatchLimit = 40;
export const favoriteNoteLimit = 1_000;

export type FavoriteListRead = { subject: string; kind: 'list'; sort: FavoriteSort; cursor?: string };
export type FavoriteRead =
  | FavoriteListRead
  | { subject: string; kind: 'review'; id: string }
  | {
      subject: string;
      kind: 'states';
      target: CollectionTarget;
      postIds?: string[];
    };
export type FavoriteCommand =
  | { kind: 'save'; target: CollectionTarget }
  | { kind: 'annotate'; id: string; note: string | null; expectedNote: string | null }
  | { kind: 'visibility'; id: string; audience: 'public' | 'private' }
  | { kind: 'move'; id: string }
  | { kind: 'remove'; id: string; expectedNote: string | null };
export type FavoriteWrite = FavoriteCommand & {
  subject: string;
  csrfFingerprint: string;
  idempotencyKey: string;
};

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid favorite request');
  return value as Record<string, unknown>;
}

function string(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > limit)
    throw new Error('Invalid favorite request');
  return value;
}

function id(value: unknown): string {
  const result = string(value, 128);
  if (result.includes(',')) throw new Error('Invalid favorite ID');
  return result;
}

export function collectionTarget(value: unknown): CollectionTarget {
  if (!isCollectionTarget(value)) throw new Error('Invalid target');
  return collectionTargetIdentity(value);
}

export function isFavoriteNote(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' &&
      value.length <= favoriteNoteLimit * 2 &&
      !value.includes('\0') &&
      value.isWellFormed() &&
      [...value].length <= favoriteNoteLimit)
  );
}

export function parseFavoriteSort(value: unknown): FavoriteSort {
  return value === 'newest' || value === 'oldest' ? value : 'manual';
}

export function validateFavoriteRead(value: unknown): FavoriteRead {
  const input = object(value);
  const subject = string(input.subject, 256);
  if (input.kind === 'review') return { subject, kind: 'review', id: id(input.id) };
  if (input.kind === 'list')
    return {
      subject,
      kind: 'list',
      sort: parseFavoriteSort(input.sort),
      ...(input.cursor === undefined ? {} : { cursor: string(input.cursor, 4096) }),
    };
  if (input.kind === 'states') {
    const target = collectionTarget(input.target);
    if (input.postIds === undefined) return { subject, kind: 'states', target };
    if (target.family === 'thread' && Array.isArray(input.postIds) && input.postIds.length <= favoriteBatchLimit)
      return { subject, kind: 'states', target, postIds: input.postIds.map(id) };
  }
  throw new Error('Invalid favorite read');
}

export function validateFavoriteWrite(value: unknown): FavoriteWrite {
  const input = object(value);
  const audience = input.audience;
  if (audience !== undefined && audience !== 'private' && audience !== 'public')
    throw new Error('Invalid favorite audience');
  const owner = {
    subject: string(input.subject, 256),
    csrfFingerprint: string(input.csrfFingerprint, 64),
    idempotencyKey: string(input.idempotencyKey, 36),
  };
  if (input.kind === 'save') return { ...owner, kind: 'save', target: collectionTarget(input.target) };
  if (input.kind === 'visibility' && (audience === 'public' || audience === 'private'))
    return { ...owner, kind: 'visibility', id: id(input.id), audience };
  if (input.kind === 'move' && ('expectedNote' in input || 'note' in input)) throw new Error('Invalid favorite move');
  if (input.kind === 'remove' && isFavoriteNote(input.expectedNote) && !('removeNote' in input))
    return {
      ...owner,
      kind: 'remove',
      id: id(input.id),
      expectedNote: input.expectedNote,
    };
  if (input.kind === 'move') return { ...owner, kind: input.kind, id: id(input.id) };
  if (input.kind === 'annotate' && isFavoriteNote(input.note) && isFavoriteNote(input.expectedNote))
    return {
      ...owner,
      kind: 'annotate',
      id: id(input.id),
      note: input.note,
      expectedNote: input.expectedNote,
    };
  throw new Error('Invalid favorite write');
}

export type FavoriteAddress = { sort?: FavoriteSort; cursor?: string };

export function favoriteAddress(input: Record<string, unknown>): FavoriteAddress {
  const sort = parseFavoriteSort(input.sort);
  return {
    ...(sort === 'manual' ? {} : { sort }),
    ...(typeof input.cursor === 'string' && input.cursor && input.cursor.length <= 4096
      ? { cursor: input.cursor }
      : {}),
  };
}
