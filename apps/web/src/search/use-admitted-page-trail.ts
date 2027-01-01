import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { advanceTrail, startTrail, type PageTrail } from './visited-pages';

type Cursor = string | undefined;
type Page = { scope: string; cursor: Cursor; next: string | null; trail: PageTrail };
type Destination =
  | 'collection-publication'
  | 'creator-editions'
  | 'footprint-timeline'
  | 'footprint-providers'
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
            ? advanceTrail(prior.trail, prior.cursor, cursor, 'next')
            : startTrail(cursor);

  useLayoutEffect(() => {
    if (status === 'pending') return;
    const page = status === 'ready' ? { scope, cursor, next, trail } : undefined;
    if (destination && router) {
      const paths: Partial<Record<Destination, Page>> = routed.get(router) ?? {};
      if (page) paths[destination] = page;
      else delete paths[destination];
      routed.set(router, paths);
    } else accepted.current = page;
  });
  return trail;
}
