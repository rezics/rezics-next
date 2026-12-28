export type ReadingCheckpoint = {
  checkpoint: string | null;
  interval: number;
  sinceCheckpoint: number;
};

/** Follow sparse pages with one extra cursor. Doubling the interval detects a repeated cycle in constant space. */
export function readingCheckpoint(
  previous: ReadingCheckpoint | null,
  cursor: string | null,
  next: string | null,
): ReadingCheckpoint | null {
  if (next !== null && (next === cursor || next === previous?.checkpoint)) return null;
  const interval = previous?.interval ?? 1;
  const elapsed = (previous?.sinceCheckpoint ?? 0) + 1;
  const advance = elapsed === interval;
  return {
    checkpoint: advance ? next : (previous?.checkpoint ?? null),
    interval: advance ? interval * 2 : interval,
    sinceCheckpoint: advance ? 0 : elapsed,
  };
}
