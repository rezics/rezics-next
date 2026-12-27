import { useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { browserSessionOwner } from '../session/browser-state';

// Only the next committed destination may offer Back. Keep the post, cursor, title and any
// contribution-list origin in the original history entry, never in the destination address.
const arrivals = new WeakMap<AnyRouter, { target: string; key: string; session: number }>();

export function useDiscussionVisit(kind: 'realm' | 'thread') {
  const router = useRouter();
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);
  return (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const from = router.state.location.state;
    const href = event.currentTarget.getAttribute('href');
    const session = browserSessionOwner.getSnapshot().revision;
    cancel.current?.();
    // An ID route can replace its pending history entry with a canonical address.
    // Both loads leave the same discussion. The committed page verifies its own identity.
    let requested = false;
    // A pending replacement may already have unmounted the thread. Keep this one
    // transition subscribed through its redirect, then release on resolution.
    function dispose() {
      stop();
      settle();
      cancel.current = undefined;
    }
    const settle = router.subscribe('onResolved', dispose);
    const stop = router.subscribe('onBeforeLoad', ({ fromLocation, toLocation }) => {
      const key = toLocation.state.__TSR_key;
      if (
        !key ||
        !from.__TSR_key ||
        fromLocation?.state.__TSR_key !== from.__TSR_key ||
        toLocation.state.__TSR_index !== from.__TSR_index + 1 ||
        (!requested && toLocation.publicHref !== href) ||
        browserSessionOwner.getSnapshot().revision !== session
      ) {
        dispose();
        return;
      }
      cancel.current = undefined;
      requested = true;
      arrivals.set(router, { target: kind + '/' + id, key, session });
    });
    cancel.current = dispose;
  };
}

export function DiscussionReturn({
  kind,
  id,
  current,
}: {
  kind: 'realm' | 'thread';
  id: string;
  current: () => boolean;
}) {
  const router = useRouter();
  const key = useLocation({ select: (location) => location.state.__TSR_key });
  const session = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const visit = arrivals.get(router);
  if (!visit || visit.target !== kind + '/' + id || visit.key !== key || visit.session !== session.revision)
    return null;
  return (
    <button
      type="button"
      className="ui-control inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      onClick={() => {
        if (
          current() &&
          arrivals.get(router) === visit &&
          router.history.location.state.__TSR_key === key &&
          browserSessionOwner.getSnapshot().revision === visit.session
        )
          router.history.back();
      }}
    >
      <ArrowLeftIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      {m.realm_back_to_conversation()}
    </button>
  );
}
