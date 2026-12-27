import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useState, type MouseEvent } from 'react';
import { browserSessionOwner } from '../../../session/browser-state';
import type { EditionSelection } from '../edition-filters';

type Visit = { scope: string; cursor?: string | undefined; focus?: string | undefined };
type Handoff = { destination: string; selection: EditionSelection };

// One deliberate hop in this tab. Keep user input off public links and discard it on arrival.
// The existing literary route owns the cursor and admits the exact return statement.
const pending = new WeakMap<AnyRouter, Handoff>();

export function useEditionFilterVisit(visit: Visit | undefined) {
  const router = useRouter({ warn: false });
  const destination = (cursor?: string, focus?: string) =>
    JSON.stringify([browserSessionOwner.getSnapshot().revision, visit?.scope, cursor, focus]);
  const [arrival] = useState(() => {
    if (!router || !visit) return;
    const saved = pending.get(router);
    return saved?.destination === destination(visit.cursor, visit.focus) ? saved.selection : undefined;
  });
  const active = !!visit;
  useEffect(() => {
    // Another Editions arrival also retires an interrupted handoff.
    if (router && active) pending.delete(router);
  }, [active, router]);
  return {
    initial: arrival,
    next:
      router && visit
        ? (href: string, cursor: string, selection: EditionSelection) => {
            pending.set(router, { destination: destination(cursor), selection });
            void router.navigate({ href });
          }
        : undefined,
    remember(event: MouseEvent, focus: string, selection: EditionSelection | undefined) {
      if (!router || !visit || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.target || link.hasAttribute('download')) return;
      if (selection) pending.set(router, { destination: destination(visit.cursor, focus), selection });
      else pending.delete(router);
    },
  };
}
