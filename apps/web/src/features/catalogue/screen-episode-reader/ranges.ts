import { spoilerLevel } from '../../pages/reading-values';
import { wholeScreenNumber } from '../screen-episode-membership.ts';
import type { ScreenEpisodeEntry, ScreenEpisodeRead } from './read';

export const episodeRangeSize = 5;

/** Only the released positions can name a range, including its final partial group. */
export function consecutiveEpisodes(entries: ScreenEpisodeEntry[], readerSpoilerLevel: number) {
  return entries.every(
    (entry, index) =>
      entry.type === 'schema:Episode' &&
      !!entry.statement &&
      spoilerLevel(entry.statement) <= readerSpoilerLevel &&
      !!entry.position &&
      wholeScreenNumber.test(entry.position) &&
      (!index || Number(entry.position) === Number(entries[index - 1]!.position) + 1),
  );
}

/** At most one neighbour. Keep both native addresses so a choice reopens the exact occurrence. */
export async function seasonRanges(
  current: ScreenEpisodeRead,
  cursor: string | undefined,
  load: (cursor?: string) => Promise<ScreenEpisodeRead>,
): Promise<ScreenEpisodeRead> {
  if (!current.ok || current.state !== 'ready' || !current.entries.length || !consecutiveEpisodes(current.entries, 0))
    return current;
  const forward = current.next;
  if (!forward && !cursor) return current;
  if (forward && (forward === cursor || current.entries.length % episodeRangeSize !== 0)) return current;
  const other = await load(forward ?? undefined);
  if (!other.ok || other.state !== 'ready' || !other.entries.length) return current;
  const first = forward ? current : other;
  const second = forward ? other : current;
  if (!first.next || first.next !== (forward ?? cursor) || first.entries.length % episodeRangeSize !== 0)
    return current;
  const entries = [...first.entries, ...second.entries];
  if (!consecutiveEpisodes(entries, 0) || new Set(entries.map((entry) => entry.membershipId)).size !== entries.length)
    return current;
  return {
    ...current,
    entries,
    next: second.next,
    boundary: { index: first.entries.length, cursor: first.next, startsHere: !!forward },
  };
}
