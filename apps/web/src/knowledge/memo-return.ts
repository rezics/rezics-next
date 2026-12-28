import type { QueryClient } from '@tanstack/react-query';
import { browserObservation } from '../reader/lifetime';
import { startTrail, type PageTrail } from '../search/visited-pages';
import type { MemoFilters, MemoState } from './memo';

/** The reader applies the second label locally, including when reopening a saved view. */
export type MemoCriteria = MemoFilters & { alsoTag?: string };

type Position = {
  cursor: string | undefined;
  trail: PageTrail;
  resume?: { cursor: string; examined: number; windows: number };
  filters: MemoCriteria;
};
type Tagged = Position & { beforeTag?: Position };
type Timeline = Tagged & { beforePair?: Tagged };
export type MemoPosition = Timeline & { beforeJournal?: Timeline };

export function firstMemos(filters: MemoCriteria = {}): MemoPosition {
  return { cursor: undefined, trail: startTrail(undefined), filters };
}

export type MemoPlace = {
  tasks?: boolean;
  active: MemoPosition;
  trashed: MemoPosition;
  list: MemoState;
  memoId?: string;
};

type Return = { owner: string; place: MemoPlace; clear: () => void; current: () => boolean; expires: number };
const returns = new WeakMap<QueryClient, Return>();

/** One short-lived coordinate per mounted reader. Neither browser history nor Query data holds a memo. */
export function memoReturn(client: QueryClient, owner: string, current: () => boolean) {
  return {
    forget() {
      returns.get(client)?.clear();
    },
    previous() {
      const entry = returns.get(client);
      if (entry?.owner === owner && entry.expires > Date.now() && current() && entry.current())
        return structuredClone(entry.place);
    },
    remember(place: MemoPlace) {
      if (!current()) return;
      returns.get(client)?.clear();
      const lifetime = browserObservation(client);
      const clear = () => {
        if (returns.get(client)?.clear !== clear) return;
        returns.delete(client);
        stopSession();
        stopExposure();
        clearTimeout(timer);
      };
      const stopSession = lifetime.subscribeRetirement(clear);
      const stopExposure = lifetime.subscribeCache((event) => {
        if (event.query.queryKey[0] === 'exposure' && event.query.queryKey[1] === 'viewer' && !current()) clear();
      });
      const duration = 15 * 60_000;
      const timer = setTimeout(clear, duration);
      returns.set(client, { owner, place: structuredClone(place), expires: Date.now() + duration, clear, current });
    },
  };
}
