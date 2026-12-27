import { Button } from '@rezics/ui/shadcn/button';
import { useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { browserSessionOwner, type BrowserObservationSnapshot } from '../reader/lifetime';
import type { DiscussionFiltersValue } from './discussion-filter-values';

type Recovery = {
  from: string;
  entry: string;
  href: string;
  reader: BrowserObservationSnapshot;
  revision: number;
  text: string;
};

// A classification change can replace the Realm host before its first page arrives.
// Keep one activation only until that exact entry settles or the reader moves on.
const arrivals = new WeakMap<AnyRouter, { owner: string; value: Recovery; dispose(): void }>();

function transfer(router: AnyRouter, owner: string, value: Recovery) {
  arrivals.get(router)?.dispose();
  const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    if (toLocation.state.__TSR_key !== value.entry || toLocation.publicHref !== value.href) dispose();
  });
  const release = browserSessionOwner.subscribe(() => {
    if (browserSessionOwner.getSnapshot().revision !== value.revision) dispose();
  });
  function dispose() {
    if (arrivals.get(router)?.value === value) arrivals.delete(router);
    window.removeEventListener('pagehide', dispose);
    release();
    stop();
  }
  arrivals.set(router, { owner, value, dispose });
  window.addEventListener('pagehide', dispose);
}

/** Carry the opening phrase once, in memory, to the first page under the remaining filters. */
export function useDiscussionReplyRecovery({
  filters,
  href,
  returnHref,
  reader,
  origin,
  loading,
  transferOwner,
}: {
  filters: DiscussionFiltersValue;
  href: (filters: DiscussionFiltersValue) => string;
  returnHref: string;
  reader: BrowserObservationSnapshot;
  origin: { isCurrent(): boolean } | undefined;
  loading: boolean;
  transferOwner?: string;
}) {
  const router = useRouter();
  const entry = useLocation({ select: (location) => location.state.__TSR_key });
  const [local, setPending] = useState<Recovery | null>(null);
  const arrival = transferOwner ? arrivals.get(router) : undefined;
  const pending = transferOwner ? (arrival?.owner === transferOwner ? arrival.value : null) : local;
  const { query, ...remaining } = filters;
  const sameReader =
    pending !== null && pending.reader === reader && pending.revision === browserSessionOwner.getSnapshot().revision;
  const arrived = sameReader && pending.entry === entry && pending.href === returnHref;

  useLayoutEffect(() => {
    // The destination entry can arrive while the previous opening results are still on screen.
    if (arrival && entry === arrival.value.entry && !loading) arrival.dispose();
    if (!pending || (sameReader && (entry === pending.from || (entry === pending.entry && loading)))) return;
    setPending(null);
  }, [arrival, pending, sameReader, entry, loading]);

  function choose() {
    if (!entry || !query || !origin?.isCurrent()) return;
    const target = href(remaining);
    const revision = browserSessionOwner.getSnapshot().revision;
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      stop();
      const next = toLocation.state.__TSR_key;
      if (next && fromLocation?.state.__TSR_key === entry && toLocation.publicHref === target) {
        const value = { from: entry, entry: next, href: target, reader, revision, text: query };
        if (transferOwner) transfer(router, transferOwner, value);
        else setPending(value);
      }
    });
    void router.navigate({ href: target }).finally(stop);
  }

  function empty(message: string) {
    return (
      <div className="min-w-0 space-y-3 py-8 text-sm">
        <p role="status" className="text-muted-foreground">
          {message}
        </p>
        {query && origin && entry && (
          <>
            <p className="max-w-prose">{m.board_discussion_search_replies_hint()}</p>
            <Button type="button" className="ui-control" onClick={choose}>
              {m.board_discussion_search_replies_choose()}
            </Button>
          </>
        )}
      </div>
    );
  }

  return { empty, initialText: arrived && !loading && origin?.isCurrent() ? pending.text : undefined };
}
