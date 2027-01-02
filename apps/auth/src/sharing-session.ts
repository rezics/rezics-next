import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { DeveloperClaim } from '@rezics/auth-contract';
import {
  checkSharing,
  listSharing,
  type SharingTarget,
  postSharing,
  stopSharing,
  type SharingChange,
  type SharingGrant,
  type SharingPage,
  type SharingTransport,
} from './sharing-request';
import type { ConsentReviewOperation } from './security-inventory';

type Position = (string | undefined)[];
const first: Position = [undefined];
type Ready = SharingPage & {
  kind: 'ready';
  position: Position;
  updated: Pick<SharingGrant, 'client_id' | 'name'> | null;
};
type View =
  | Ready
  | { kind: 'unavailable'; acknowledged: boolean }
  | { kind: 'loading' | 'stale' | 'unconfirmed' | 'signedOut' | 'denied' };
const loading = { kind: 'loading' } as const;

export function useSharing(
  transport: SharingTransport = postSharing,
  target?: SharingTarget,
  operation?: ConsentReviewOperation | null,
) {
  const client_id = target?.client_id;
  const account_id = target?.account_id;
  const [view, setView] = useState<View>(loading);
  const [uncertain, setUncertain] = useState(false);
  const sending = useRef(false);
  const [review, setReview] = useState<SharingChange | null>(null);
  const accepted = useRef<Ready | null>(null);
  const scope = useRef<Pick<SharingPage, 'account_id' | 'viewer'> | null>(null);
  const active = useRef<AbortController | null>(null);
  const visible = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const initiator = useRef<Element | null>(null);

  const load = useCallback(
    async (position: Position, account?: string, change?: SharingChange, manual = true) => {
      if (!visible.current || active.current || (operation && !operation.isCurrent())) return;
      const controller = new AbortController();
      active.current = controller;
      const expected = account || !manual || client_id ? scope.current : null;
      const reviewed = accepted.current;
      const changed = change ? reviewed?.grants.find((grant) => grant.client_id === change.client_id) : undefined;
      accepted.current = null;
      initiator.current = manual ? document.activeElement : null;
      setView(loading);
      setReview(null);
      const signal = operation?.signal ? AbortSignal.any([controller.signal, operation.signal]) : controller.signal;
      const retired = () => active.current !== controller || signal.aborted || (operation && !operation.isCurrent());
      let acknowledged = false;
      if (change) {
        sending.current = client_id === undefined;
        operation?.record('dispatched');
        const result = await stopSharing(transport, signal, change).catch(() => 'unconfirmed' as const);
        if (retired()) return;
        sending.current = false;
        acknowledged = result === 'confirmed';
        if (!acknowledged) setUncertain(true);
        // A viewer change during the final session check can follow a committed write.
        operation?.record(result === 'confirmed' ? 'acknowledged' : 'unknown');
        if (retired()) return;
        if (result === 'signedOut' || result === 'denied' || result === 'hold') {
          active.current = null;
          setView({ kind: result === 'hold' ? 'unconfirmed' : result });
          return;
        }
        if (!acknowledged && reviewed) position = reviewed.position;
      }

      // Refresh the page that held the affected grant after an unknown outcome. A read is never a receipt.
      const page = await (
        client_id !== undefined && account_id !== undefined
          ? checkSharing(transport, signal, { client_id, account_id }, expected?.viewer)
          : listSharing(transport, signal, position.at(-1), expected?.viewer)
      ).catch(() => 'unavailable' as const);
      if (retired()) return;
      active.current = null;
      if (typeof page === 'string') {
        setView(page === 'unavailable' ? { kind: page, acknowledged } : { kind: page });
      } else if (expected && (expected.account_id !== page.account_id || expected.viewer !== page.viewer)) {
        setView({ kind: 'stale' });
      } else {
        const ready: Ready = {
          ...page,
          kind: 'ready',
          position,
          updated: acknowledged && changed ? { client_id: changed.client_id, name: changed.name } : null,
        };
        scope.current = { account_id: page.account_id, viewer: page.viewer };
        accepted.current = ready;
        setView(ready);
      }
    },
    [transport, client_id, account_id, operation],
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
      sending.current = false;
      accepted.current = null;
      initiator.current = null;
      active.current?.abort();
      active.current = null;
    }
    function hide() {
      const interrupted = sending.current;
      retire();
      flushSync(() => {
        if (interrupted) setUncertain(true);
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
      scope.current = null;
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
    uncertain,
    dismiss() {
      setUncertain(false);
      heading.current?.focus();
    },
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
      view.kind === 'ready' && after ? () => void load([...view.position.slice(-31), after], view.account_id) : null,
  };
}
