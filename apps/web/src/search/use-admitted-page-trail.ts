import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { useSparseNavigation, type SparseTurn } from './use-sparse-navigation';
import { advanceTrail, startTrail, type PageTrail } from './visited-pages';

type Cursor = string | undefined;
type Page = {
  scope: string;
  cursor: Cursor;
  next: string | null;
  trail: PageTrail;
  following: boolean;
  returned: boolean;
  turn: SparseTurn;
};
type Destination =
  | 'concept-works'
  | 'atlas-gallery'
  | 'blog-entries'
  | 'collection-publication'
  | 'creator-editions'
  | 'footprint-timeline'
  | 'footprint-providers'
  | 'template-gallery'
  | 'moderation-appeals'
  | 'workbench-queue'
  | 'game-packages'
  | 'game-releases'
  | 'path-roots'
  | 'path-bindings'
  | 'realm-author'
  | 'event-timeline'
  | 'subject-discussions'
  | 'subject-realms'
  | 'publication-signals'
  | 'zone-window'
  | 'zone-directory'
  | 'owned-zones'
  | 'profile-books'
  | 'profile-activity'
  | 'catalogue-reports';
// Some routes key the entire editor by address. Preserve one path per independent list
// across that remount, never records or a path from another reader or filter.
const routed = new WeakMap<AnyRouter, Partial<Record<Destination, Page>>>();

/** Route readers admit addresses only after a successful read, including Back or Forward. */
export function useAdmittedPageTrail(
  scope: string,
  cursor: Cursor,
  next: string | null,
  status: 'ready' | 'pending' | 'reset' = 'ready',
  destination?: Destination,
) {
  return useAdmittedWindow(scope, cursor, next, status, destination).trail;
}

/** A route can replace an admitted empty address, preserving its visible page number. */
export function useAdmittedWindow(
  scope: string,
  cursor: Cursor,
  next: string | null,
  status: 'ready' | 'pending' | 'reset',
  destination: Destination | undefined,
  replaceEmpty?: (cursor: string) => void,
) {
  const router = useRouter({ warn: false });
  const accepted = useRef<Page | undefined>(undefined);
  const saved = destination && router ? routed.get(router)?.[destination] : accepted.current;
  const prior = saved?.scope === scope ? saved : undefined;
  const trail =
    !prior || !cursor
      ? startTrail(cursor)
      : prior.cursor === cursor
        ? prior.trail
        : prior.trail.prior.includes(cursor)
          ? advanceTrail(prior.trail, prior.cursor, cursor, 'previous')
          : prior.next === cursor
            ? prior.following
              ? prior.trail
              : advanceTrail(prior.trail, prior.cursor, cursor, 'next')
            : startTrail(cursor);

  // A previously visible page may have been withdrawn. Respect Previous and Back:
  // following the empty page forward again would trap the reader on the page they left.
  const returned = !!prior && (prior.cursor === cursor ? prior.returned : prior.trail.prior.includes(cursor));
  const turn: SparseTurn =
    prior && (prior.cursor === cursor || (prior.following && prior.next === cursor)) ? prior.turn : {};
  const sparse = useSparseNavigation({
    turn,
    cursor: cursor ?? null,
    next: status === 'ready' && replaceEmpty && !returned ? next : null,
    prior: trail.prior,
    replace: (target) => replaceEmpty?.(target),
  });
  useLayoutEffect(() => {
    if (status === 'pending') return;
    const page =
      status === 'ready' ? { scope, cursor, next, trail, turn, returned, following: sparse.pending } : undefined;
    if (destination && router) {
      const paths: Partial<Record<Destination, Page>> = routed.get(router) ?? {};
      if (page) paths[destination] = page;
      else delete paths[destination];
      routed.set(router, paths);
    } else accepted.current = page;
  });
  const repeated = !!next && turn.target === cursor && !!turn.skipped?.includes(next);
  return { trail, pending: sparse.pending, cycle: sparse.cycle || repeated };
}
