import type { PageAuthor } from '../identity/read';
import type { LibrarySubject } from '../library/reads';
import type {
  FavoritePageKey,
  FavoriteSort,
  FavoriteEntry as NativeEntry,
  FavoritePage as NativePage,
} from '@rezics/client';

export type { FavoritePageKey, FavoriteSort, FavoriteStates } from '@rezics/client';
export type FavoriteTarget = NonNullable<NativeEntry['target']> & {
  subject?: LibrarySubject | undefined;
  author?: PageAuthor;
};
export type FavoriteEntry = Omit<NativeEntry, 'target'> & { target: FavoriteTarget | null };
export type FavoritePage = Omit<NativePage, 'entries'> & { entries: FavoriteEntry[] };

export const favoriteBatchLimit = 40;
export const favoriteNoteLimit = 1_000;

type SaveOptions = Destination & { audience?: 'public' | 'private' };
type Destination = { collectionId?: string };
export type FavoriteListRead = Destination & { subject: string; kind: 'list'; sort: FavoriteSort; cursor?: string };
export type FavoriteStatesRead = Destination & {
  subject: string;
  kind: 'states';
  copies?: string;
  threadId: string;
  postIds: string[];
};
export type FavoriteRead =
  | FavoriteListRead
  | FavoriteStatesRead
  | (Destination & { subject: string; kind: 'resource'; copies?: string; resource: FavoritePageKey });
export type FavoriteCommand =
  | (SaveOptions & { kind: 'save'; threadId: string; postId?: string })
  | (SaveOptions & { kind: 'save'; resource: FavoritePageKey })
  | { kind: 'annotate'; id: string; note: string | null; expectedNote: string | null }
  | { kind: 'visibility'; id: string; audience: 'public' | 'private' }
  | { kind: 'move'; id: string }
  | { kind: 'remove'; id: string };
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

function pageKey(value: unknown): FavoritePageKey {
  const { resourceKind, resourceId } = object(value);
  if (
    resourceKind !== 'subject' &&
    resourceKind !== 'zone' &&
    resourceKind !== 'realm' &&
    resourceKind !== 'conversation' &&
    resourceKind !== 'collection'
  )
    throw new Error('Invalid favorite page');
  return { resourceKind, resourceId: id(resourceId) };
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
  const destination = input.collectionId === undefined ? {} : { collectionId: id(input.collectionId) };
  const copies = input.copies === undefined ? {} : { copies: string(input.copies, 4096) };
  if (input.kind === 'resource')
    return { ...destination, ...copies, subject, kind: 'resource', resource: pageKey(input.resource) };
  if (input.kind === 'list')
    return {
      ...destination,
      subject,
      kind: 'list',
      sort: parseFavoriteSort(input.sort),
      ...(input.cursor === undefined ? {} : { cursor: string(input.cursor, 4096) }),
    };
  if (input.kind === 'states' && Array.isArray(input.postIds) && input.postIds.length <= favoriteBatchLimit)
    return {
      ...destination,
      ...copies,
      subject,
      kind: 'states',
      threadId: id(input.threadId),
      postIds: input.postIds.map(id),
    };
  throw new Error('Invalid favorite read');
}

export function validateFavoriteWrite(value: unknown): FavoriteWrite {
  const input = object(value);
  const audience = input.audience;
  if (audience !== undefined && audience !== 'private' && audience !== 'public')
    throw new Error('Invalid favorite audience');
  const owner = {
    ...(input.kind === 'save' && audience ? { audience: audience as 'public' | 'private' } : {}),
    ...(input.kind === 'save' && input.collectionId !== undefined ? { collectionId: id(input.collectionId) } : {}),
    subject: string(input.subject, 256),
    csrfFingerprint: string(input.csrfFingerprint, 64),
    idempotencyKey: string(input.idempotencyKey, 36),
  };
  if (input.kind === 'save' && 'resource' in input)
    return { ...owner, kind: 'save', resource: pageKey(input.resource) };
  if (input.kind === 'save')
    return {
      ...owner,
      kind: 'save',
      threadId: id(input.threadId),
      ...(input.postId === undefined ? {} : { postId: id(input.postId) }),
    };
  if (input.kind === 'visibility' && (audience === 'public' || audience === 'private'))
    return { ...owner, kind: 'visibility', id: id(input.id), audience };
  if (input.kind === 'move' && ('expectedNote' in input || 'note' in input)) throw new Error('Invalid favorite move');
  if (input.kind === 'move' || input.kind === 'remove') return { ...owner, kind: input.kind, id: id(input.id) };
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
