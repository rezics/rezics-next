import { readWithin } from '../kernel/read-deadline';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor } from '../search/visited-pages';
import type { StudioPage, StudioResult } from './contract';
import type { VersionAddress, VersionNavigation } from './version-navigation';

/** A browsing request may pass empty pages. A requested exact position and Back never move forward. */
export async function readVersionWindow<T extends StudioPage<unknown>>(
  navigation: VersionNavigation,
  address: VersionAddress | null,
  cursor: string | null,
  signal: AbortSignal,
  current: () => boolean,
  read: (cursor: string | null, signal: AbortSignal) => Promise<StudioResult<T>>,
) {
  const prior = address?.movement === 'next' ? [...navigation.trail.prior, navigation.cursor] : [];
  const group = await readSparseWindows<StudioResult<T>>({
    signal,
    current,
    cursor,
    prior,
    follow: () => address !== null && address.movement !== 'previous',
    async read(position, active) {
      try {
        return await readWithin((guard) => read(position, guard), active, 15_000);
      } catch {
        return { ok: false, error: { kind: 'unavailable', message: '' } };
      }
    },
    next: (result) => (result.ok && result.value.items.length === 0 ? result.value.nextCursor : null),
  });
  const offer = group.value.ok ? group.value.value.nextCursor : null;
  const cycle = offer !== null && (seenCursor(group.history, offer) || prior.includes(offer));
  const result: StudioResult<T> = cycle
    ? { ok: false, error: { kind: 'stale', message: 'The continuation repeated a page.' } }
    : group.value;
  return { cursor: group.cursor, result };
}
