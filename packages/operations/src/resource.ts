import {
  isCollectionTarget,
  isLibraryCollectionTarget,
  libraryCollectionTarget,
  type CollectionTarget,
  type ResourceLocator,
} from './collection-target.ts';

export * from './collection-target.ts';

export type ResourceSummary = CollectionTarget &
  Readonly<{
    title: string | null;
    /** Current destination of an exact Post, supplied by Content on disclosure. */
    threadId?: string;
    post?: Readonly<{ authorId: string; createdAt: string; isReply: boolean }>;
  }>;

/** Stable Catalogue locators only. The Chapter stays the occurrence's ordinary Subject. */
export type ReadingDestination = {
  context: string;
  holderId: string;
  statement: string;
  series?: { id: string; statement: string };
  language?: string;
  languageStatement?: string;
  origin?: { id: string; statement: string };
};

export type PresentedReadingDestination =
  | { state: 'unavailable' }
  | (ReadingDestination & {
      state: 'available';
      holderTitle: string | null;
      position: string | null;
      originUnavailable?: true;
    });

export type CollectionReading = { revision: number; currentMemberId: string | null };
export type ReadingChoice = 'skip' | 'done';
export const COLLECTION_PLAN_LIMIT = 13;

/** The occurrence ID names an assertion or managed placement. Repeated targets stay distinct. */
export type CollectionOccurrence = {
  id: string;
  target: CollectionTarget | null;
  resource?: ResourceSummary | null;
};

/** Withheld occurrences keep their own identity for private management. */
export type CollectionMembership = CollectionOccurrence & {
  subjectId: string | null;
  destination?: PresentedReadingDestination;
  readingChoice?: ReadingChoice;
  addedAt: string;
  note: string | null;
};

/** Decode the native owner key without inferring a resource's identity from its catalogue projection. */
export function memberTarget(row: { targetFamily: string; targetId: string }): CollectionTarget {
  const target =
    row.targetFamily === 'collection'
      ? libraryCollectionTarget(row.targetId)
      : { family: row.targetFamily, id: row.targetId };
  if (!isCollectionTarget(target)) throw new Error('Invalid stored Collection target');
  return target;
}

/** Never reuse disclosure across resolver boundaries, even for a forged matching UUID. */
export function resourceKey(target: ResourceLocator): string {
  return JSON.stringify(
    isLibraryCollectionTarget(target) ? [target.family, target.id, target.subjectOwner] : [target.family, target.id],
  );
}

export function sameResource(a: ResourceLocator | null | undefined, b: ResourceLocator): boolean {
  return !!a && a.family === b.family && a.id === b.id && isLibraryCollectionTarget(a) === isLibraryCollectionTarget(b);
}

export {
  readingPassage,
  readingPassageKey,
  validPassageCoordinates,
  passageCoordinates,
  type ReadingPassage,
} from './reading-passage.ts';
export { readingDay, readingTarget, readingNote, type ReadingTarget } from './reading-schedule.ts';
export {
  spoilerReadiness,
  type ReadingReadiness,
  finishedReadingStop,
  readingPlacement,
  readingStop,
  sameReadingLocation,
  sameReadingStop,
  type ReadingStop,
} from './reading-stop.ts';
export {
  checkReadingChallenge,
  readingChallengeLimit,
  sameReadingChallenge,
  validReadingChallenge,
  type ChallengePoint,
  type ChallengeSelection,
  type ReadingChallenge,
} from './reading-challenge.ts';
export {
  canCompareReadingEditions,
  checkReadingCorrespondence,
  type EditionReading,
  type ReadingCorrespondence,
} from './reading-correspondence.ts';
