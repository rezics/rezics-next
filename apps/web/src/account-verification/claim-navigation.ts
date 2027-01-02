import { useState } from 'react';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';

/** Both claim projections replace one window. A movement retains only addresses in this mounted visit. */
export function useClaimNavigation() {
  const [{ cursor, trail }, setPage] = useState<{ cursor: string | undefined; trail: PageTrail }>(() => ({
    cursor: undefined,
    trail: startTrail(undefined),
  }));
  return {
    cursor,
    trail,
    move(target?: string, movement: PageMove = 'first') {
      setPage({ cursor: target, trail: advanceTrail(trail, cursor, target, movement) });
    },
  };
}
