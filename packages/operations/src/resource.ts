import { isCollectionTarget, type CollectionTarget, type Resource } from './collection-target.ts';

export {
  COLLECTION_TARGET_FAMILIES,
  isCollectionTarget,
  isCollectionTargetFamily,
  type CollectionTarget,
  type Resource,
} from './collection-target.ts';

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

/** Withheld occurrences keep their own identity for private management. */
export type CollectionMembership = {
  id: string;
  target: CollectionTarget | null;
  subjectId: string | null;
  resource?: ResourceSummary | null;
  destination?: PresentedReadingDestination;
  readingChoice?: ReadingChoice;
  addedAt: string;
  note: string | null;
};

/** Decode persisted member columns without inferring the family from an optional Subject projection. */
export function memberTarget(row: { targetFamily: string; targetId: string }): CollectionTarget {
  const target = { family: row.targetFamily, id: row.targetId };
  if (!isCollectionTarget(target)) throw new Error('Invalid stored Collection target');
  return target;
}

/** An in-memory lookup key. Keep the two native fields on the wire and in storage. */
export function resourceKey({ family, id }: Resource): string {
  return JSON.stringify([family, id]);
}

export function sameResource(a: Resource | null | undefined, b: Resource): boolean {
  return !!a && a.family === b.family && a.id === b.id;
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
