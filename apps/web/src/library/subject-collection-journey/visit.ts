import { collectionCursor } from './cursor';

export type SubjectCollectionVisit = Readonly<{
  cursor: string | undefined;
  previousCursor: string | undefined;
  page: number;
  canGoPrevious: boolean;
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
