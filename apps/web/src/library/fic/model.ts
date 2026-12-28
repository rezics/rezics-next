import type { FicDraft, FicItem, FicPoint, FicReading } from '@rezics/operations/fic';

export type FicReadiness = 'unknown' | 'waiting' | 'ready' | 'unmarked';

/** A sequence must agree on both its named version and its optional exact subject.
 * Route numbers name alternatives. Later route numbers imply no earlier completion. */
export function pointReadiness(waiting?: FicPoint, canon?: FicPoint): FicReadiness {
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

export function ficReadiness({ waiting, canon }: FicDraft): FicReadiness {
  return pointReadiness(waiting, canon);
}

export function ficDraft({
  id: _id,
  revision: _revision,
  createdAt: _created,
  updatedAt: _updated,
  ...draft
}: FicItem): FicDraft {
  return draft;
}

export function todayLocal(date = new Date()): string {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function currentFicReading(item: FicDraft) {
  return item.readings?.at(-1);
}

/** A fresh reading or an earlier or incomparable position closes a previous one-time reveal. */
export function needsNewReveal(before: FicDraft, after: FicDraft) {
  if (before.canon && pointReadiness(before.canon, after.canon) !== 'ready') return true;
  if (!before.readings?.length) return false;
  return (
    (after.readings?.length ?? 0) !== before.readings.length ||
    (currentFicReading(before)?.chapter ?? 0) > (currentFicReading(after)?.chapter ?? 0)
  );
}

export type FicStatus = FicReading['status'] | 'later';
export function ficStatus(item: FicDraft): FicStatus {
  return currentFicReading(item)?.status ?? 'later';
}

/** Progress is reader supplied, independent of opening a link and of the author's publication status. */
export function withReading(item: FicDraft, next: FicReading, index = item.readings?.length ?? 0): FicDraft {
  const readings = [...(item.readings ?? [])];
  if (!Number.isInteger(index) || index < 0 || index > readings.length) throw new RangeError('Invalid reading');
  readings[index] = next;
  return { ...item, readings };
}

export const readingStatuses = ['reading', 'paused', 'finished', 'dropped'] as const;

export function activeReading(item: FicDraft) {
  const before = currentFicReading(item);
  return before && (before.status === 'reading' || before.status === 'paused') ? before : undefined;
}

/** A chapter correction must not resume a paused reading or overwrite a completed one. */
export function withProgress(
  item: FicDraft,
  change: Pick<FicReading, 'chapter' | 'status' | 'finishedAt'>,
  day: string,
): FicDraft {
  const before = activeReading(item);
  if (!before) return withReading(item, { startedAt: day, ...change });
  return withReading(item, { ...before, ...change }, item.readings!.length - 1);
}
