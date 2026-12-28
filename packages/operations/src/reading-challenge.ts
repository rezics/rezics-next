import { finishedReadingStop, type ReadingStop } from './reading-stop.ts';

export const readingChallengeLimit = 12;
export type ReadingChallenge = { members: string[]; minimum: number };
export type ChallengeSelection = ReadingChallenge & { collectionId: string; anchor?: string };

const occurrence = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function validReadingChallenge({ members, minimum }: ReadingChallenge) {
  return (
    Array.isArray(members) &&
    Number.isInteger(minimum) &&
    minimum >= 1 &&
    minimum <= members.length &&
    members.length <= readingChallengeLimit &&
    new Set(members).size === members.length &&
    members.every((id) => occurrence.test(id))
  );
}

export function sameReadingChallenge(a: ReadingChallenge, b: ReadingChallenge | undefined) {
  return (
    !!b &&
    a.minimum === b.minimum &&
    a.members.length === b.members.length &&
    a.members.every((id, index) => b.members[index] === id)
  );
}

export type ChallengePoint<T extends ReadingStop> = { revision: number; stop: T; challenge?: ReadingChallenge };

/**
 * The trusted host supplies the current reader's marks and an anonymous point read.
 * A missing stop or edited club rule never reduces the required population.
 */
export async function checkReadingChallenge<T extends ReadingStop>(
  selection: ChallengeSelection,
  marks: readonly (ReadingStop & { finished: boolean })[],
  read: (collectionId: string, memberId: string, signal: AbortSignal) => Promise<ChallengePoint<T> | undefined>,
  signal: AbortSignal,
) {
  const { members, minimum, collectionId, anchor } = selection;
  if (
    !occurrence.test(collectionId) ||
    !validReadingChallenge(selection) ||
    (anchor !== undefined && !members.includes(anchor))
  )
    throw new Error('Invalid reading challenge');
  const points: (ChallengePoint<T> | undefined)[] = [];
  for (let i = 0; i < members.length; i += 3) {
    signal.throwIfAborted();
    points.push(...(await Promise.all(members.slice(i, i + 3).map((id) => read(collectionId, id, signal)))));
  }
  signal.throwIfAborted();
  let changed = false;
  const revisions = new Set<number>();
  const entries = members.map((id, index) => {
    const point = points[index];
    if (
      !point ||
      point.stop.id !== id ||
      point.stop.collectionId !== collectionId ||
      !Number.isSafeInteger(point.revision) ||
      point.revision < 1
    )
      return { id, finished: false, stop: undefined };
    revisions.add(point.revision);
    if (id === anchor && !sameReadingChallenge(selection, point.challenge)) changed = true;
    const saved = marks.find((row) => row.collectionId === collectionId && row.id === id);
    return { id, finished: finishedReadingStop(point.stop, saved), stop: point.stop };
  });
  const count = entries.filter((entry) => entry.finished).length;
  const state =
    changed || revisions.size > 1
      ? 'changed'
      : entries.some((entry) => !entry.stop)
        ? 'unavailable'
        : count >= minimum
          ? 'complete'
          : 'active';
  return { state, count, minimum, entries } as const;
}
