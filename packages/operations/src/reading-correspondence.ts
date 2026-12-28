import { finishedReadingStop, readingPlacement, sameReadingStop, type ReadingStop } from './reading-stop.ts';
import { isCollectionTarget } from './collection-target.ts';
import type { PresentedReadingDestination } from './resource.ts';

type Mark = ReadingStop & { finished: boolean };
export type EditionReading = {
  stop: ReadingStop;
  destination: Extract<PresentedReadingDestination, { state: 'available' }>;
  revision: number;
};

export type ReadingCorrespondence<T extends EditionReading = EditionReading> = {
  current: T;
  counterpart: T;
  confirmed: boolean;
};

/** This only selects candidates from the current reader's shelf. It establishes no correspondence. */
export function canCompareReadingEditions(current: ReadingStop, saved: Mark) {
  const [context, holder] = current.placement?.split(':') ?? [];
  const [otherContext, other] = saved.placement?.split(':') ?? [];
  return (
    saved.finished === true &&
    isCollectionTarget({ family: 'subject', id: current.readingWorkId }) &&
    current.readingWorkId === saved.readingWorkId &&
    !!context &&
    context === otherContext &&
    current.passage === undefined &&
    saved.passage === undefined &&
    current.target.startsWith('subject/') &&
    saved.target.startsWith('subject/') &&
    (current.collectionId !== saved.collectionId || current.id !== saved.id) &&
    !!holder &&
    !!other &&
    holder !== other
  );
}

function matches(expected: ReadingStop, point: EditionReading) {
  return (
    point.destination.state === 'available' &&
    Number.isSafeInteger(point.revision) &&
    point.revision > 0 &&
    expected.readingWorkId === point.stop.readingWorkId &&
    sameReadingStop(expected, point.stop) &&
    point.stop.passage === undefined &&
    point.stop.placement === readingPlacement(point.destination)
  );
}

/** Preview two anonymous public points. Confirm only the pair the reader explicitly reviewed.
 * A confirmed result is advice for this spoiler control alone. It never marks the current stop finished. */
export async function checkReadingCorrespondence<T extends EditionReading>(
  choice:
    | { kind: 'review'; current: ReadingStop; revision: number; counterpart: ReadingStop }
    | { kind: 'confirm'; reviewed: ReadingCorrespondence },
  read: (collectionId: string, memberId: string, signal: AbortSignal) => Promise<T | undefined>,
  saved: (collectionId: string, memberId: string) => Mark | undefined,
  signal: AbortSignal,
): Promise<ReadingCorrespondence<T> | undefined> {
  signal.throwIfAborted();
  if (choice.kind === 'confirm' && choice.reviewed.confirmed) return;
  const expected = choice.kind === 'review' ? choice.current : choice.reviewed.current.stop;
  const other = choice.kind === 'review' ? choice.counterpart : choice.reviewed.counterpart.stop;
  const revision = choice.kind === 'review' ? choice.revision : choice.reviewed.current.revision;
  const mark = saved(other.collectionId, other.id);
  if (
    !mark ||
    mark.readingWorkId !== other.readingWorkId ||
    !sameReadingStop(other, mark) ||
    !canCompareReadingEditions(expected, mark)
  )
    return;
  const [current, counterpart] = await Promise.all([
    read(expected.collectionId, expected.id, signal),
    read(other.collectionId, other.id, signal),
  ]);
  signal.throwIfAborted();
  const latest = saved(other.collectionId, other.id);
  if (
    !current ||
    !counterpart ||
    !matches(expected, current) ||
    !matches(other, counterpart) ||
    current.revision !== revision ||
    (expected.collectionId === other.collectionId && current.revision !== counterpart.revision) ||
    (choice.kind === 'confirm' && counterpart.revision !== choice.reviewed.counterpart.revision) ||
    latest?.readingWorkId !== current.stop.readingWorkId ||
    !finishedReadingStop(counterpart.stop, latest)
  )
    return;
  return { current, counterpart, confirmed: choice.kind === 'confirm' };
}
