import { libraryListQuery } from '../read-query';

/** Installed `pageQuery` default; native cap is 100. */
export const SUBJECT_COLLECTION_PAGE_LIMIT = 20;
/** Installed Collection and subject-collection cursor cap. */
export const SUBJECT_COLLECTION_CURSOR_MAX_LENGTH = 4_096;

export type ExactPublicCount = { kind: 'exact'; value: number } | { kind: 'unknown' };

export type PublicCollectionRow = {
  id: string;
  curatorAccountId: string;
  title: string;
  multiplicity: number;
  curator: { id: string; handle: string | null; displayName: string | null } | null;
};

export type ChooserCollectionRow = {
  id: string;
  curatorAccountId: string;
  title: string;
  description?: string;
  presentationKind?: string | null;
  presentationLabel?: string;
  previewSubjectId?: string;
  memberCount?: number;
  curator: { id: string; handle: string | null; displayName: string | null } | null;
  membershipKind?: 'curated' | 'dynamic';
  builtinKind?: string;
  visibility?: 'private' | 'public' | 'unlisted';
};

export type SubjectCollectionVisit = Readonly<{
  cursor: string | undefined;
  previousCursor: string | undefined;
  page: number;
  canGoPrevious: boolean;
}>;

export type BoundCollectionPage<T> = Readonly<{
  rows: readonly T[];
  next: string | null;
  count?: ExactPublicCount;
  visit: SubjectCollectionVisit;
  generation: number;
}>;

export type CapturedChooserTarget = Readonly<{
  id: string;
  title: string;
  included?: boolean;
  created?: boolean;
  distinction?: string;
  addedMemberId?: string;
  visibility?: ChooserCollectionRow['visibility'];
}>;

export function firstCollectionVisit(): SubjectCollectionVisit {
  return { cursor: undefined, previousCursor: undefined, page: 1, canGoPrevious: false };
}

export function nextCollectionVisit(visit: SubjectCollectionVisit, frontier: string | null): SubjectCollectionVisit {
  const cursor = collectionCursor(frontier);
  if (!cursor) throw new Error('Invalid subject collection frontier');
  return { cursor, previousCursor: visit.cursor, page: visit.page + 1, canGoPrevious: true };
}

export function previousCollectionVisit(visit: SubjectCollectionVisit): SubjectCollectionVisit | null {
  if (!visit.canGoPrevious) return null;
  const page = visit.page - 1;
  return page === 1
    ? firstCollectionVisit()
    : { cursor: visit.previousCursor, previousCursor: undefined, page, canGoPrevious: false };
}

export function collectionCursor(input: unknown): string | undefined {
  if (input === undefined || input === null || input === '') return undefined;
  if (typeof input !== 'string' || input.length > SUBJECT_COLLECTION_CURSOR_MAX_LENGTH)
    throw new Error('Invalid subject collection cursor');
  return input;
}

export function collectionFrontier(input: unknown): string | null {
  if (input === null || input === undefined || input === '') return null;
  return collectionCursor(input) ?? null;
}

export function publicCountOf(input: unknown): ExactPublicCount {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { kind: 'unknown' };
  const value = input as { value?: unknown; exact?: unknown };
  if (value.exact !== true || !Number.isSafeInteger(value.value) || (value.value as number) < 0)
    return { kind: 'unknown' };
  return { kind: 'exact', value: value.value as number };
}

export function subjectCollectionListQuery(cursor?: string) {
  return libraryListQuery(cursor, SUBJECT_COLLECTION_PAGE_LIMIT);
}

function isMemberCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isCuratedWriteDestination(row: {
  membershipKind?: string;
  builtinKind?: unknown;
  memberCount?: unknown;
}): boolean {
  if (row.builtinKind !== undefined) return false;
  // Native curated summaries may omit membershipKind. Only a reported count distinguishes them then.
  return row.membershipKind === 'curated' || (row.membershipKind === undefined && isMemberCount(row.memberCount));
}

export function emptyCollectionPage<T>(generation = 0): BoundCollectionPage<T> {
  return { rows: [], next: null, visit: firstCollectionVisit(), generation };
}

export function replaceCollectionPage<T>(
  current: BoundCollectionPage<T> | undefined,
  rows: readonly T[],
  next: string | null,
  visit: SubjectCollectionVisit,
  count?: ExactPublicCount,
): BoundCollectionPage<T> {
  return {
    rows,
    next,
    visit,
    generation: (current?.generation ?? 0) + 1,
    ...(count ? { count } : {}),
  };
}

export function curatorOf(input: unknown): PublicCollectionRow['curator'] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as { id?: unknown; handle?: unknown; displayName?: unknown };
  if (typeof value.id !== 'string' || !value.id) return null;
  return {
    id: value.id,
    handle: typeof value.handle === 'string' ? value.handle : null,
    displayName: typeof value.displayName === 'string' ? value.displayName : null,
  };
}

export function projectPublicCollection(row: unknown): PublicCollectionRow | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const value = row as Record<string, unknown>;
  if (typeof value.id !== 'string' || !value.id || typeof value.title !== 'string') return null;
  if (!Number.isSafeInteger(value.multiplicity) || (value.multiplicity as number) < 1) return null;
  return {
    id: value.id,
    curatorAccountId: typeof value.curatorAccountId === 'string' ? value.curatorAccountId : '',
    title: value.title,
    multiplicity: value.multiplicity as number,
    curator: curatorOf(value.curator),
  };
}

export function projectChooserCollection(row: unknown, subjectId?: string): ChooserCollectionRow | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const value = row as Record<string, unknown>;
  if (typeof value.id !== 'string' || !value.id) return null;
  const title = typeof value.title === 'string' ? value.title : value.id;
  const kind =
    value.presentationKindSource === 'owner' && typeof value.presentationKind === 'string'
      ? value.presentationKind
      : value.presentationKindSource === 'mixed'
        ? null
        : undefined;
  // Keep only the positive match for this Subject. A chooser has no use for the other private IDs.
  const includesSubject =
    subjectId &&
    value.previewStatus === 'ready' &&
    Array.isArray(value.previewMembers) &&
    value.previewMembers
      .slice(0, 3)
      .some((member) => member?.subjectId === subjectId && member.subject?.id === subjectId);
  const { membershipKind, builtinKind } = value;
  if (membershipKind !== undefined && membershipKind !== 'curated' && membershipKind !== 'dynamic') return null;
  if (builtinKind !== undefined && typeof builtinKind !== 'string') return null;
  const visibility =
    value.visibility === 'private' || value.visibility === 'public' || value.visibility === 'unlisted'
      ? value.visibility
      : undefined;
  return {
    id: value.id,
    curatorAccountId: typeof value.curatorAccountId === 'string' ? value.curatorAccountId : '',
    title,
    ...(typeof value.description === 'string' && value.description.trim()
      ? { description: value.description.trim() }
      : {}),
    ...(kind === undefined ? {} : { presentationKind: kind }),
    ...(subjectId && includesSubject ? { previewSubjectId: subjectId } : {}),
    ...(isMemberCount(value.memberCount) ? { memberCount: value.memberCount } : {}),
    curator: curatorOf(value.curator),
    ...(membershipKind ? { membershipKind } : {}),
    ...(builtinKind === undefined ? {} : { builtinKind }),
    ...(visibility ? { visibility } : {}),
  };
}

/** A display preference can help order this window. It cannot exclude another type or prove membership. */
export function chooserDestinations(
  rows: readonly ChooserCollectionRow[],
  subject: { id: string; type: string },
  publicRows?: readonly PublicCollectionRow[] | null,
  addedId?: string | null,
  confirmed?: ReadonlySet<string>,
) {
  const occurrences = new Map(publicRows?.map((row) => [row.id, row.multiplicity]));
  // Leave room in the four quick choices for a new matching list and a mixed list,
  // even when several previews already include this exact Subject.
  let placements = 0;
  let suggested = false;
  let mixed = false;
  return rows
    .filter(isCuratedWriteDestination)
    .map((row) => {
      const added = row.id === addedId || confirmed?.has(row.id) === true;
      const count = row.visibility === 'public' && !added ? occurrences.get(row.id) : undefined;
      const included = !!count || added || row.previewSubjectId === subject.id;
      const match = row.presentationKind === subject.type;
      let rank = match || row.presentationKind == null ? 4 : 5;
      if (included) {
        rank = placements++ < 2 ? 0 : 3;
      } else if (match && !suggested) {
        rank = 1;
        suggested = true;
      } else if (row.presentationKind === null && !mixed) {
        rank = 2;
        mixed = true;
      }
      return { row, included, count, rank };
    })
    .sort((a, b) => a.rank - b.rank);
}

export function projectPublicPage(page: unknown): {
  collections: PublicCollectionRow[];
  next: string | null;
  count: ExactPublicCount;
} {
  if (!page || typeof page !== 'object' || Array.isArray(page)) throw new Error('Kernel library read failed');
  const value = page as { collections?: unknown; next?: unknown; count?: unknown };
  if (!Array.isArray(value.collections)) throw new Error('Kernel library read failed');
  return {
    collections: value.collections.flatMap((row) => {
      const projected = projectPublicCollection(row);
      return projected ? [projected] : [];
    }),
    next: collectionFrontier(value.next),
    count: publicCountOf(value.count),
  };
}

export function projectChooserPage(
  page: unknown,
  subjectId?: string,
): { collections: ChooserCollectionRow[]; next: string | null } {
  if (!page || typeof page !== 'object' || Array.isArray(page)) throw new Error('Kernel library read failed');
  const value = page as { collections?: unknown; next?: unknown };
  if (!Array.isArray(value.collections)) throw new Error('Kernel library read failed');
  return {
    collections: value.collections.flatMap((row) => {
      const projected = projectChooserCollection(row, subjectId);
      return projected ? [projected] : [];
    }),
    next: collectionFrontier(value.next),
  };
}

export function collectionReadFailure(error: unknown): 'expired' | 'closed' | 'unavailable' {
  const value = error as { name?: unknown; message?: unknown } | null;
  if (
    value?.name === 'StaleCursorError' ||
    (typeof value?.message === 'string' && value.message.includes('stale_cursor'))
  )
    return 'expired';
  if (
    typeof value?.message === 'string' &&
    (value.message.includes('closed') || value.message.includes('PlatformClosed'))
  )
    return 'closed';
  return 'unavailable';
}
