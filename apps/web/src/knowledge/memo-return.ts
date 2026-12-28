import type { QueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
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
  openEntry?: string;
};

type Return = { owner: string; place: MemoPlace; clear: () => void; current: () => boolean; expires: number };
const returns = new WeakMap<QueryClient, Return>();

export function memoOwner(observation: number | undefined, locale: string, view?: string, entry?: string) {
  return JSON.stringify([observation, locale, view, entry]);
}

/** Only the accepted navigation can select the new memo. No private address in history. */
export async function openSavedMemo(
  router: AnyRouter,
  client: QueryClient,
  locale: string,
  owner: string,
  current: () => boolean,
  memoId: string,
) {
  if (!current()) return;
  const href = '/' + locale + '/knowledge';
  const stop = router.history.subscribe(({ action, location }) => {
    stop();
    const entry = location.state.__TSR_key;
    if (action.type !== 'PUSH' || location.href !== href || !entry) return;
    memoReturn(client, owner, current).remember({
      active: firstMemos(),
      trashed: firstMemos(),
      list: 'active',
      memoId,
      openEntry: entry,
    });
  });
  await router.navigate({ href }).finally(stop);
}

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
