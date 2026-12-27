import { classifySubjectInput } from '../subject/pasted-reference';
import { copyFieldInputIsTooLong } from './copy-field-input';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function copiesSubjectId(value: unknown): string | undefined {
  return typeof value === 'string' && value.length === 36 && uuid.test(value) ? value : undefined;
}

/** Keep the requested operands until address admission; invalid input must never become an unfiltered read. */
export type CopiesQuery = {
  subjectId?: unknown;
  platformId?: unknown;
  kind?: unknown;
  status?: unknown;
  location?: unknown;
  locationState?: unknown;
  cursor?: unknown;
};
export function copiesQuery(input: unknown): CopiesQuery {
  if (!input || typeof input !== 'object') return {};
  const record = input as Record<string, unknown>;
  const work = typeof record.work === 'string' ? classifySubjectInput(record.work, 'https://rezics.com') : null;
  const subjectId =
    record.subjectId !== undefined ? record.subjectId : work?.kind === 'exact' ? work.subjectId : record.work;
  return {
    ...(record.platformId !== undefined ? { platformId: record.platformId } : {}),
    ...(subjectId !== undefined ? { subjectId } : {}),
    ...(record.kind !== undefined ? { kind: record.kind } : {}),
    ...(record.status !== undefined ? { status: record.status } : {}),
    ...(record.location !== undefined ? { location: record.location } : {}),
    ...(record.locationState !== undefined ? { locationState: record.locationState } : {}),
    ...(record.cursor !== undefined ? { cursor: record.cursor } : {}),
  };
}

export type CopiesLocationFilter = { platformId?: string; location?: string; locationState?: 'unassigned' };

export function validCopiesLocation(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.isWellFormed() &&
    !value.includes('\0') &&
    !copyFieldInputIsTooLong('location', value)
  );
}

export function copiesLocationSearch(filter: CopiesLocationFilter): CopiesLocationFilter {
  return {
    ...(filter.platformId ? { platformId: filter.platformId } : {}),
    ...(filter.location !== undefined
      ? { location: filter.location }
      : filter.locationState === 'unassigned'
        ? { locationState: 'unassigned' as const }
        : {}),
  };
}

export function matchesCopiesLocation(value: string | null | undefined, filter: CopiesLocationFilter): boolean {
  if (filter.location !== undefined) return value === filter.location;
  return filter.locationState !== 'unassigned' || value === null;
}

export function matchesInventory(
  copy: { location: string | null; kind?: string | null; status: string; platformId?: string | null },
  filter: CopiesLocationFilter & { kind?: string | null; status?: string | null },
) {
  return (
    (!filter.platformId || copy.platformId === filter.platformId) &&
    (!filter.kind || copy.kind === filter.kind) &&
    (!filter.status || copy.status === filter.status) &&
    matchesCopiesLocation(copy.location, filter)
  );
}

export type CopiesAddress = CopiesLocationFilter & {
  subjectId: string | null;
  kind: string | null;
  status: string | null;
  cursor: string | null;
  locale: string;
  issue?: 'platform' | 'subject' | 'kind' | 'status' | 'location' | 'cursor';
};
const absent = (value: unknown) => value === undefined || value === '';
const requestedText = (value: unknown): string | null =>
  absent(value) ? null : typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
const requestedFilter = (value: unknown): string | null =>
  value === undefined ? null : typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
const vocabularyId = /^[a-z][a-z0-9_.-]{0,63}(?![\s\S])/;
const invalidVocabulary = (value: unknown) =>
  value !== undefined && (typeof value !== 'string' || !vocabularyId.test(value));

export function copiesAddress(input: unknown, locale: string): CopiesAddress {
  const query = copiesQuery(input);
  const badLocation =
    (query.location !== undefined && (!validCopiesLocation(query.location) || query.locationState !== undefined)) ||
    (query.locationState !== undefined && query.locationState !== 'unassigned');
  const issue =
    query.platformId !== undefined && !copiesSubjectId(query.platformId)
      ? 'platform'
      : !absent(query.subjectId) && !copiesSubjectId(query.subjectId)
        ? 'subject'
        : invalidVocabulary(query.kind)
          ? 'kind'
          : invalidVocabulary(query.status)
            ? 'status'
            : badLocation
              ? 'location'
              : !absent(query.cursor) && (typeof query.cursor !== 'string' || query.cursor.length > 2048)
                ? 'cursor'
                : undefined;
  return {
    subjectId: requestedText(query.subjectId),
    ...(typeof query.platformId === 'string' ? { platformId: query.platformId } : {}),
    kind: requestedFilter(query.kind),
    status: requestedFilter(query.status),
    ...(!badLocation && typeof query.location === 'string' ? { location: query.location } : {}),
    ...(!badLocation && query.locationState === 'unassigned' ? { locationState: 'unassigned' as const } : {}),
    cursor: requestedText(query.cursor),
    locale,
    ...(issue ? { issue } : {}),
  };
}
export function sameCopiesAddress(a: CopiesAddress, b: CopiesAddress): boolean {
  return (
    a.subjectId === b.subjectId &&
    a.platformId === b.platformId &&
    a.kind === b.kind &&
    a.status === b.status &&
    a.location === b.location &&
    a.locationState === b.locationState &&
    a.cursor === b.cursor &&
    a.locale === b.locale &&
    a.issue === b.issue
  );
}
