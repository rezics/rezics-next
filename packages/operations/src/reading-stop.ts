import type { FicPoint } from './fic.ts';
import { passageCoordinates } from './reading-passage.ts';
import type { ReadingTarget } from './reading-schedule.ts';
import type { CollectionMembership, ReadingDestination } from './resource.ts';

export type ReadingStop = {
  collectionId: string;
  id: string;
  target: string;
  chapter: string;
  placement?: string;
  /** A comparison hint from an exact public point. Never part of progress identity. */
  readingWorkId?: string;
  passage?: string;
};

/** Use only admitted chapter coordinates. A change of title or printed numbering keeps the placement. */
export function readingPlacement(destination: ReadingDestination): string {
  return [
    destination.context,
    destination.holderId,
    destination.statement,
    destination.series?.id,
    destination.series?.statement,
    destination.language,
    destination.languageStatement,
  ].join(':');
}

// Accept only a public, already disclosed point. Never derive a placement from a title or date.
export function readingStop(
  collectionId: string,
  member: Pick<CollectionMembership, 'id' | 'target' | 'destination'>,
  assignment: ReadingTarget,
  readingWorkId?: string,
): ReadingStop | undefined {
  const { id, target, destination } = member;
  if (!id || !target || (destination !== undefined && destination?.state !== 'available')) return;
  return {
    collectionId,
    id,
    target: [target.subjectOwner, target.family, target.id].filter(Boolean).join('/'),
    chapter: assignment.chapter,
    ...(destination ? { placement: readingPlacement(destination) } : {}),
    ...(destination && !assignment.passage && readingWorkId ? { readingWorkId } : {}),
    ...(assignment.passage ? { passage: passageCoordinates(assignment.passage) } : {}),
  };
}

export function sameReadingLocation(a: ReadingStop, b: ReadingStop): boolean {
  return (
    a.collectionId === b.collectionId &&
    a.id === b.id &&
    a.target === b.target &&
    a.passage === b.passage &&
    a.placement === b.placement
  );
}

/** A deadline can move. Each repeat of the same chapter has its own member ID. */
export function sameReadingStop(a: ReadingStop, b: ReadingStop): boolean {
  return sameReadingLocation(a, b) && a.chapter === b.chapter;
}

export function finishedReadingStop(
  current: ReadingStop | undefined,
  saved: (ReadingStop & { finished: boolean }) | null | undefined,
): boolean {
  return spoilerReadiness({ kind: 'stop', current, saved }) === 'ready';
}

export type ReadingReadiness = 'unknown' | 'waiting' | 'ready' | 'unmarked';

export function spoilerReadiness(
  boundary:
    | {
        kind: 'stop';
        current: ReadingStop | undefined;
        saved: (ReadingStop & { finished: boolean }) | null | undefined;
      }
    | { kind: 'sequence'; waiting: FicPoint | undefined; canon: FicPoint | undefined },
): ReadingReadiness {
  if (boundary.kind === 'stop') {
    const { current, saved } = boundary;
    if (!current || !saved || !sameReadingStop(current, saved)) return 'unknown';
    return saved.finished === true ? 'ready' : 'waiting';
  }
  const { waiting, canon } = boundary;
  if (!waiting) return 'unmarked';
  if (
    !canon ||
    waiting.subjectId !== canon.subjectId ||
    waiting.unit !== canon.unit ||
    waiting.version.trim().normalize() !== canon.version.trim().normalize()
  )
    return 'unknown';
  if (waiting.unit === 'route' && waiting.chapter !== canon.chapter) return 'unknown';
  return canon.chapter >= waiting.chapter ? 'ready' : 'waiting';
}
