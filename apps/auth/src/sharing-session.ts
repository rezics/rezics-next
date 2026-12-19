import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { DeveloperClaim } from '@rezics/auth-contract';
import {
  listSharing,
  postSharing,
  stopSharing,
  type SharingChange,
  type SharingGrant,
  type SharingPage,
  type SharingTransport,
} from './sharing-request';

type Position = (string | undefined)[];
const first: Position = [undefined];
type Ready = SharingPage & { kind: 'ready'; position: Position; updated: boolean };
type View = Ready | { kind: 'loading' | 'stale' | 'unconfirmed' | 'signedOut' | 'denied' | 'unavailable' };
const loading = { kind: 'loading' } as const;

export function useSharing(transport: SharingTransport = postSharing) {
  const [view, setView] = useState<View>(loading);
  const [review, setReview] = useState<SharingChange | null>(null);
  const accepted = useRef<Ready | null>(null);
  const active = useRef<AbortController | null>(null);
  const visible = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const initiator = useRef<Element | null>(null);

  const load = useCallback(
    async (position: Position, account?: string, change?: SharingChange, manual = true) => {
      if (!visible.current || active.current) return;
      const controller = new AbortController();
      active.current = controller;
      accepted.current = null;
      initiator.current = manual ? document.activeElement : null;
      setView(loading);
      setReview(null);
      if (change) {
        const result = await stopSharing(transport, controller.signal, change).catch(() => 'unconfirmed' as const);
        if (active.current !== controller) return;
        if (result !== 'confirmed') {
          active.current = null;
          setView({ kind: result });
          return;
        }
      }

      // A successful change invalidates the reviewed revision and may move the page boundary.
      const page = await listSharing(transport, controller.signal, position.at(-1)).catch(() => 'unavailable' as const);
      if (active.current !== controller) return;
      active.current = null;
      if (typeof page === 'string') {
        setView({ kind: page });
      } else if (account && account !== page.account_id) {
        setView({ kind: 'stale' });
      } else {
        const ready: Ready = { ...page, kind: 'ready', position, updated: !!change };
        accepted.current = ready;
        setView(ready);
      }
    },
    [transport],
  );

  useLayoutEffect(() => {
    if (view.kind === 'loading') return;
    if (initiator.current && (document.activeElement === initiator.current || document.activeElement === document.body))
      heading.current?.focus();
    initiator.current = null;
  }, [view]);

  useLayoutEffect(() => {
    function open() {
      visible.current = true;
      void load(first, undefined, undefined, false);
    }
    function retire() {
      visible.current = false;
      accepted.current = null;
      initiator.current = null;
      active.current?.abort();
      active.current = null;
    }
    function hide() {
      retire();
      flushSync(() => {
        setView(loading);
        setReview(null);
      });
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) open();
    }
    open();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      retire();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [load]);

  function select(grant: SharingGrant, stop?: DeveloperClaim) {
    if (view.kind !== 'ready' || accepted.current !== view || !view.grants.includes(grant) || review) return;
    if (stop && !grant.claims.includes(stop)) return;
    setReview({
      action: 'revoke',
      account_id: view.account_id,
      client_id: grant.client_id,
      revision: grant.revision,
      retain: stop ? grant.claims.filter((claim) => claim !== stop) : [],
    });
  }

  function confirm() {
    // Only this displayed page can be spent, once. Neither stale nor lost replies replay the change.
    if (review && view === accepted.current) void load(first, review.account_id, review);
  }

  const after = view.kind === 'ready' ? view.next : null;
  return {
    view,
    heading,
    review,
    select,
    confirm,
    cancel: () => setReview(null),
    reload: () => void load(first),
    previous:
      view.kind === 'ready' && view.position.length > 1
        ? () => void load(view.position.slice(0, -1), view.account_id)
        : null,
    next:
      view.kind === 'ready' && after
        ? () => void load([...view.position.slice(-31), after], view.account_id)
        : null,
  };
}
